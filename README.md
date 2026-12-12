# Simulador de cajas CS2

Web hecha con Node.js + Express que simula la apertura de cajas de Counter-Strike 2.

## Uso

Requiere Node.js 20.19 o superior y Docker.

```bash
cp .env.example .env      # y rellena MONGO_PASSWORD (openssl rand -hex 24)
docker compose up -d      # MongoDB
npm install
npm start                 # http://localhost:4000 (PORT en .env)
```

`npm run dev` reinicia el servidor al cambiar archivos.

## Características

- Las 42 cajas de armas de CS2 y las 2 nuevas "Terminal" (44 contenedores en total).
- Probabilidades oficiales de Valve (79,92 % / 15,98 % / 3,2 % / 0,64 % / 0,26 %), 10 % de StatTrak™,
  float real dentro del rango de cada skin y patrón aleatorio. El sorteo se hace en el servidor (`crypto`).
- Ruleta animada con sonido, apertura múltiple (×1–×5), apertura rápida y modal de revelado.
- Cuentas de usuario (correo, nombre y contraseña). Inventario y estadísticas guardados por cuenta en MongoDB
  (máximo 1500 objetos por cuenta; después se borran los más antiguos).
- Precio actual de mercado de cada skin en euros, según desgaste, StatTrak™ y fase, y valor total del inventario.

## MongoDB

- Corre en el contenedor `simulador-cajas-mongo`, en el puerto **27018** (se cambia con `MONGO_PORT`) y solo es
  accesible desde la propia máquina. Los datos están en un volumen de Docker.
- Imagen `mongo:4.4.18`: es la última versión que arranca en una Raspberry Pi 4. Las siguientes exigen ARMv8.2-A.
- El usuario y la contraseña de `.env` solo se aplican la primera vez que se crea el volumen.
- Copia de seguridad:
  `docker exec simulador-cajas-mongo sh -c 'mongodump -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --archive --gzip' > copia.gz`

## Precios

Salen de la API pública de [Skinport](https://docs.skinport.com/) y se renuevan como mucho cada 5 minutos. Se muestra la
oferta más barata en ese momento. Si no hay ofertas, o solo alguna suelta con un precio disparatado, se muestra el precio
de referencia de Skinport precedido de `≈`.

## Actualizar las cajas

Cuando Valve publique una caja nueva:

```bash
npm run update-data
```

Descarga los datos de [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) y regenera `data/cases.json`.

## API

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/cases` | Lista de cajas |
| GET | `/api/cases/:id` | Contenido y probabilidades de una caja |
| POST | `/api/cases/:id/open` | Abre la caja (requiere sesión). Body: `{ "count": 1-10 }` |
| POST | `/api/auth/register` | Crea una cuenta. Body: `{ email, username, password }` |
| POST | `/api/auth/login` | Inicia sesión. Body: `{ login, password }` (`login`: correo o usuario) |
| POST | `/api/auth/logout` | Cierra la sesión |
| GET | `/api/auth/me` | Usuario actual o `null` |
| GET | `/api/inventory` | Inventario con precios actuales (requiere sesión) |
| DELETE | `/api/inventory` | Vacía el inventario y las estadísticas (requiere sesión) |
