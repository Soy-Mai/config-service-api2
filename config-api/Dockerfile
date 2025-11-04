# Imagen base
FROM node:20

# Carpeta de trabajo dentro del contenedor
WORKDIR /app

# Copiar package.json y package-lock.json para instalar dependencias
COPY package*.json ./

# Instalar dependencias
RUN npm install

# Copiar el resto del código al contenedor
COPY . .

# Puerto en el que correrá la API
EXPOSE 3000

# Comando para iniciar la API
CMD ["npm", "run", "dev"]
