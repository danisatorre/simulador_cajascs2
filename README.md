# Simulador de cajas CS2

Web hecha con Node.js + Express que simula la apertura de cajas de Counter-Strike 2.

## Uso

```bash
npm install
npm start          # http://localhost:3000
```

`npm run dev` reinicia el servidor al cambiar archivos.

## Características

- Las 42 cajas de armas de CS2 y las 2 nuevas "Terminal" (44 contenedores en total).
- Probabilidades oficiales de Valve (79,92 % / 15,98 % / 3,2 % / 0,64 % / 0,26 %), 10 % de StatTrak™,
  float real dentro del rango de cada skin y patrón aleatorio. El sorteo se hace en el servidor (`crypto`).
- Ruleta animada con sonido, apertura múltiple (×1–×5), apertura rápida y modal de revelado.
- Inventario y estadísticas guardados en el navegador (localStorage).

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
| POST | `/api/cases/:id/open` | Abre la caja. Body: `{ "count": 1-10 }` |
