# Etapa 1: Construção
FROM --platform=linux/amd64 node:18 AS base

# Define o diretório de trabalho
WORKDIR /app

# Copia o package.json e o yarn.lock
COPY package.json yarn.lock ./

# Copia o arquivo de esquema do Prisma
COPY prisma/schema.prisma ./prisma/

# Instala as dependências usando o Yarn 4.x conforme definido no packageManager
RUN  yarn install

# Recompila bcrypt para a arquitetura do Docker
RUN npm rebuild bcrypt --build-from-source

# Copia o restante da aplicação
COPY . .

# Compila a aplicação NestJS
RUN yarn run build

# Inicia o servidor NestJS
CMD ["yarn", "start"]
