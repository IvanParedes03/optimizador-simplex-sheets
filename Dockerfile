# Usamos una imagen ligera de Python
FROM python:3.10-slim

# Creamos un usuario para no correr como root (seguridad de Hugging Face)
RUN useradd -m -u 1000 user
USER user
ENV PATH="/home/user/.local/bin:${PATH}"

WORKDIR /app

# Copiamos los requisitos e instalamos
COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir --upgrade -r requirements.txt

# Copiamos el resto del código
COPY --chown=user . .

# Exponemos el puerto 7860 (el estándar de Hugging Face)
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "7860"]