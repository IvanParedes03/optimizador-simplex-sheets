from fastapi import FastAPI, Header, HTTPException
from pulp import *
from pydantic import BaseModel
from typing import List
import os

SECRET_KEY = os.getenv("API_KEY")
app = FastAPI()

class Restriccion(BaseModel):
    nombre: str
    coeffs: List[float]
    signo: str
    rhs: float

class Problema(BaseModel):
    n_vars: int
    sentido: str
    obj_coeffs: List[float]
    restricciones: List[Restriccion]

@app.get("/")
def home():
    return {"status": "Servidor de Optimización Activo"}

@app.post("/resolver")
def resolver(data: Problema, x_api_key: str = Header(None)):
    if x_api_key != SECRET_KEY:
        raise HTTPException(status_code=403, detail="Acceso denegado")

    # Configuración del problema
    sentido = LpMaximize if data.sentido.upper() == "MAXIMIZAR" else LpMinimize
    prob = LpProblem("Optimizacion_Universitaria", sentido)

    # Variables de decisión
    variables = [LpVariable(f"X{i+1}", lowBound=0) for i in range(data.n_vars)]

    # Función Objetivo
    prob += lpSum([data.obj_coeffs[i] * variables[i] for i in range(data.n_vars)])

    # Restricciones
    for r in data.restricciones:
        formula = lpSum([r.coeffs[j] * variables[j] for j in range(data.n_vars)])
        if r.signo == "<=": 
            prob += (formula <= r.rhs, r.nombre)
        elif r.signo == ">=": 
            prob += (formula >= r.rhs, r.nombre)
        else: 
            prob += (formula == r.rhs, r.nombre)

    # Resolver con CBC
    prob.solve(PULP_CBC_CMD(msg=0))

    # Extracción segura de resultados
    val_z = value(prob.objective) if value(prob.objective) is not None else 0.0

    # Construir variables con Costo Reducido (v.dj) en lugar de "---"
    res_variables = []
    for v in variables:
        valor_v = v.varValue if v.varValue is not None else 0.0
        costo_red = v.dj if v.dj is not None else 0.0
        res_variables.append([v.name, valor_v, costo_red])

    # Construir restricciones con Precio Sombra (.pi) y Holgura (.slack)
    res_restricciones = []
    for r in data.restricciones:
        c = prob.constraints.get(r.nombre)
        p_sombra = c.pi if (c and c.pi is not None) else 0.0
        holgura = c.slack if (c and c.slack is not None) else 0.0
        res_restricciones.append([r.nombre, p_sombra, holgura])

    return {
        "status": LpStatus[prob.status],
        "z": val_z,
        "variables": res_variables,
        "restricciones": res_restricciones
    }

@app.api_route("/debug", methods=["GET", "POST"])
def debug():
    return {"status": "El servidor está funcionando y esta ruta es accesible"}