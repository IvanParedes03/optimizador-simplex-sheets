import math
import os
import secrets
from typing import List, Optional

import pulp
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator

SECRET_KEY = os.getenv("API_KEY", "").strip()
MAX_VARS = 200
MAX_CONSTRAINTS = 200
SOLVER_TIME_LIMIT_SEC = 10

app = FastAPI(
    title="Optimizador Simplex API",
    description="API opcional de respaldo (LP/MILP con PuLP/CBC). Para Google Sheets se recomienda el complemento con HiGHS WASM 100% local.",
    version="2.0.0",
)


class Restriccion(BaseModel):
    nombre: str = Field(..., min_length=1, max_length=120)
    coeffs: List[float]
    signo: str
    rhs: float

    @field_validator("signo")
    @classmethod
    def validar_signo(cls, value: str) -> str:
        s = value.strip()
        if s in ("<=", "≤", "=<"):
            return "<="
        if s in (">=", "≥", "=>"):
            return ">="
        if s in ("=", "=="):
            return "="
        raise ValueError(f"Signo inválido '{value}'. Usa '<=', '>=' o '='.")

    @field_validator("coeffs")
    @classmethod
    def validar_coeffs_finitos(cls, values: List[float]) -> List[float]:
        if any(not math.isfinite(v) for v in values):
            raise ValueError("Todos los coeficientes deben ser números finitos.")
        return values

    @field_validator("rhs")
    @classmethod
    def validar_rhs_finito(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("El límite (RHS) debe ser un número finito.")
        return value


class Problema(BaseModel):
    n_vars: int = Field(..., ge=1, le=MAX_VARS)
    sentido: str
    obj_coeffs: List[float]
    var_names: Optional[List[str]] = None
    restricciones: List[Restriccion] = Field(default_factory=list, max_length=MAX_CONSTRAINTS)

    @field_validator("sentido")
    @classmethod
    def validar_sentido(cls, value: str) -> str:
        s = value.strip().upper()
        if s in ("MAX", "MAXIMIZAR", "MAXIMIZE"):
            return "MAXIMIZAR"
        if s in ("MIN", "MINIMIZAR", "MINIMIZE"):
            return "MINIMIZAR"
        raise ValueError(f"Sentido inválido '{value}'. Usa 'MAXIMIZAR' o 'MINIMIZAR'.")

    @field_validator("obj_coeffs")
    @classmethod
    def validar_obj_finitos(cls, values: List[float]) -> List[float]:
        if any(not math.isfinite(v) for v in values):
            raise ValueError("Todos los coeficientes de la función objetivo deben ser finitos.")
        return values

    @model_validator(mode="after")
    def validar_dimensiones(self) -> "Problema":
        if len(self.obj_coeffs) != self.n_vars:
            raise ValueError(
                f"obj_coeffs tiene {len(self.obj_coeffs)} elementos, pero n_vars={self.n_vars}."
            )
        if self.var_names is not None and len(self.var_names) != self.n_vars:
            raise ValueError(
                f"var_names tiene {len(self.var_names)} elementos, pero n_vars={self.n_vars}."
            )
        for idx, r in enumerate(self.restricciones):
            if len(r.coeffs) != self.n_vars:
                raise ValueError(
                    f"La restricción '{r.nombre}' (#{idx + 1}) tiene {len(r.coeffs)} coeficientes, "
                    f"pero n_vars={self.n_vars}."
                )
        return self


@app.get("/")
def home():
    return {"status": "Servidor de Optimización Activo", "version": "2.0.0"}


@app.get("/health")
def health():
    return {"status": "ok", "auth_configured": bool(SECRET_KEY)}


@app.post("/resolver")
def resolver(data: Problema, x_api_key: Optional[str] = Header(None)):
    if not SECRET_KEY:
        raise HTTPException(
            status_code=503,
            detail="Servidor sin API_KEY configurada en el entorno.",
        )
    if not x_api_key or not secrets.compare_digest(x_api_key, SECRET_KEY):
        raise HTTPException(status_code=403, detail="Acceso denegado")

    sentido = pulp.LpMaximize if data.sentido == "MAXIMIZAR" else pulp.LpMinimize
    prob = pulp.LpProblem("Optimizacion_Simplex", sentido)

    nombres_vars = data.var_names or [f"X{i + 1}" for i in range(data.n_vars)]
    variables = [pulp.LpVariable(f"v_{i}", lowBound=0) for i in range(data.n_vars)]

    # Función objetivo
    prob += pulp.lpSum(data.obj_coeffs[i] * variables[i] for i in range(data.n_vars))

    # Restricciones guardando referencia directa al objeto LpConstraint (evita fallos por espacios/tildes)
    constraint_refs = []
    for idx, r in enumerate(data.restricciones):
        formula = pulp.lpSum(r.coeffs[j] * variables[j] for j in range(data.n_vars))
        if r.signo == "<=":
            expr = formula <= r.rhs
        elif r.signo == ">=":
            expr = formula >= r.rhs
        else:
            expr = formula == r.rhs
        c_name = f"r_{idx}"
        prob += (expr, c_name)
        constraint_refs.append((r, prob.constraints[c_name]))

    # Resolver con límite de tiempo para evitar bloqueos
    prob.solve(pulp.PULP_CBC_CMD(msg=0, timeLimit=SOLVER_TIME_LIMIT_SEC))
    status_str = pulp.LpStatus[prob.status]

    if prob.status != pulp.LpStatusOptimal:
        mensajes = {
            "Infeasible": "El problema es infactible: las restricciones se contradicen.",
            "Unbounded": "El problema no está acotado: la función objetivo crece infinitamente.",
            "Not Solved": "El solver no pudo completar la resolución dentro del tiempo límite.",
        }
        return {
            "status": status_str,
            "mensaje": mensajes.get(status_str, f"Estado del solver: {status_str}"),
            "z": None,
            "variables": [],
            "restricciones": [],
        }

    val_z = pulp.value(prob.objective)
    val_z = float(val_z) if val_z is not None else 0.0

    res_variables = []
    for nombre_orig, v in zip(nombres_vars, variables):
        valor_v = float(v.varValue) if v.varValue is not None else 0.0
        costo_red = float(v.dj) if v.dj is not None else 0.0
        res_variables.append([nombre_orig, valor_v, costo_red])

    res_restricciones = []
    for r, c in constraint_refs:
        p_sombra = float(c.pi) if c.pi is not None else 0.0
        holgura = float(c.slack) if c.slack is not None else 0.0
        res_restricciones.append([r.nombre, p_sombra, holgura])

    return {
        "status": status_str,
        "mensaje": "Solución óptima encontrada.",
        "z": val_z,
        "variables": res_variables,
        "restricciones": res_restricciones,
    }
