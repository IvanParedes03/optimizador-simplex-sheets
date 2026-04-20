from fastapi import FastAPI, Header, HTTPException
from pulp import *
from pydantic import BaseModel
from typing import List
import os

SECRET_KEY = os.getenv("API_KEY")

app = FastAPI()

# Definimos la estructura de los datos que vienen de Google Sheets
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
    # Seguridad básica para que solo tú uses tu Space
    if x_api_key != SECRET_KEY:
        raise HTTPException(status_code=403, detail="Acceso denegado")

    # --- Lógica de PuLP ---
    sentido = LpMaximize if data.sentido.upper() == "MAXIMIZAR" else LpMinimize
    prob = LpProblem("Optimizacion_Universitaria", sentido)
    
    # Crear variables X1, X2...
    variables = [LpVariable(f"X{i+1}", lowBound=0) for i in range(data.n_vars)]
    
    # Función Objetivo
    prob += lpSum([data.obj_coeffs[i] * variables[i] for i in range(data.n_vars)])
    
    # Restricciones
    for r in data.restricciones:
        formula = lpSum([r.coeffs[j] * variables[j] for j in range(data.n_vars)])
        if r.signo == "<=": prob += (formula <= r.rhs, r.nombre)
        elif r.signo == ">=": prob += (formula >= r.rhs, r.nombre)
        else: prob += (formula == r.rhs, r.nombre)

    # Resolver con el solver por defecto (CBC)
    prob.solve(PULP_CBC_CMD(msg=0))

    return {
        "status": LpStatus[prob.status],
        "z": value(prob.objective),
        "variables": [[v.name, v.varValue, "---"] for v in variables],
        "restricciones": [[n, prob.constraints[n].pi, prob.constraints[n].slack] for n in [r.nombre for r in data.restricciones]]
    }
@app.api_route("/debug", methods=["GET", "POST"])
def debug():
    return {"status": "El servidor está funcionando y esta ruta es accesible"}