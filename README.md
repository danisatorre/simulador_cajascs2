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

- 44 cajas, 47 colecciones de armas y 242 cápsulas de pegatinas. Probabilidades oficiales de Valve en las cajas
  (79,92 % / 15,98 % / 3,2 % / 0,64 % / 0,26 %) y 10 % de StatTrak™. En colecciones y cápsulas cada grado es 5 veces más
  raro que el anterior. Float real dentro del rango de cada skin. Todos los sorteos se hacen en el servidor (`crypto`).
- Cuentas con foto de perfil opcional, y vista para cambiar el nombre, la foto y la contraseña. El correo es único; el
  nombre se puede repetir, y entonces hay que entrar con el correo.
- Cuentas de usuario con saldo ficticio, inventario (máximo 1500 objetos) y estadísticas en MongoDB.
- Venta de skins a su precio actual de mercado.
- **Niveles**: jugar da experiencia y cada nivel da saldo, hasta el 150. El nivel nunca baja, aunque se pierda todo.
- **Cajas de nivel**: 16 cajas gratis (niveles 5, 10, 20… 150), cada una con su espera de 24 horas. Se abren sueltas, todas
  a la vez o en una batalla.
- **Cajas de regalo** al subir de nivel: Kilowatt cada 5, Dreams & Nightmares cada 10, CS:GO Weapon Case 3 cada 50 y
  Operation Bravo cada 100.
- **Colección personal** pública (sin límite de skins, que no se pueden vender ni apostar) con el nivel y el tamaño del
  inventario de cada jugador.
- Las colecciones que repiten el contenido de una caja no se ofrecen (`repeatsCase` en `lib/catalog.js`), pero se usan
  en los contratos de mejora.
- **Caja inicial** gratuita, sin límite ni espera. Casi siempre da skins de 0,03 a 0,05 €, nunca más de 5 €, y no da
  experiencia.
- Minijuegos: upgrader (sin límite de skins), contratos de mejora, crash, plinko, ruleta, bote y batallas de cajas (contra
  usuarios o bots, con las cajas que se quiera).
- **Tienda** (`#/store`): cualquier skin, agente o pegatina del catálogo a precio de mercado más un 5 %, directa al inventario.
- **Cajas especiales**: una con los 63 agentes y otra con todas las skins souvenir.
- **Blue gems**: los patrones de las Case Hardened casi todos azules se distinguen en toda la web, tienen su filtro en el
  inventario y valen de 20 a 500 veces más. Salen con la probabilidad real de su patrón.
- **Ver en 3D y en CS2**: el botón «Ver» de cada tarjeta (o la tarjeta entera, donde no sirve para elegirla) abre el modelo 3D
  con su float y su patrón, y desde ahí se puede abrir esa misma skin en el juego.
- **Granja de criptos** (`#/farm`): se paga una vez y produce saldo hasta llenarse, a las 24 horas. Tiene cinco niveles.
- Batallas de 2 a 5 jugadores o 2 contra 2, en las que gana quien más saca o quien menos, con token dorado opcional y
  enlace para invitar. Quien la crea puede llenar los huecos con bots, y cualquier batalla terminada se puede recrear con un
  botón, a los precios del momento, hasta que se borra (24 horas).
- Panel **En directo** a la izquierda de todas las vistas (en pantallas estrechas, arriba) con lo que saca cada usuario en
  el momento. Guarda las últimas 40 jugadas en memoria (`lib/feed.js`).
- **Chat** entre jugadores en un desplegable abajo a la derecha, en todas las vistas. Todos pueden leerlo, pero para escribir
  hay que iniciar sesión. Guarda los últimos 50 mensajes en memoria (`lib/chat.js`) y limita los que se envían seguidos.
- **La gallina**: juego de habilidad gratis y sin límite, en el que se gana saldo a partir del undécimo obstáculo.
  Se puede ampliar para que ocupe toda la web.
- **¿Más cara o más barata?**: juego gratis e infinito para ganar saldo adivinando precios de skins.
- **Administración** (`#/admin`): los usuarios con rol `admin` crean, editan y eliminan cajas personalizadas y dan el rol a otros.

## Tarjeta al compartir

Al compartir la web en WhatsApp, Discord, etc. sale una tarjeta con su logo (`public/share.jpg`), y en las invitaciones a
batallas, otra con dos espadas (`public/share-battle.jpg`) y los datos de la batalla. Se generan en `lib/share.js` y necesitan
que `PUBLIC_URL` sea la dirección pública de la web.

## Administradores

Cada usuario tiene en la base de datos un campo `role`, que es `client` por defecto. El primer administrador se crea desde
la terminal, con la cuenta ya registrada y MongoDB en marcha (no hace falta parar la web):

```bash
npm run set-role -- correo@ejemplo.com admin     # con client se le quita
```

A partir de ahí, los administradores pueden dar el rol a otros desde la web. Quitarlo solo se puede con la orden anterior.

Las cajas personalizadas llevan las skins, la imagen y la probabilidad de cada grado que se elijan. Su precio se calcula como
el de las demás, así que devuelven el mismo 90 %. Al eliminar una, o cambiar sus skins o
probabilidades, se cancelan las batallas sin empezar que la usen y se devuelve el dinero; las skins que ya han salido de ella
no cambian.

## Economía

Salvo los contratos y la granja, nada devuelve de media más de lo que cuesta, para que no se pueda ganar dinero repitiendo lo mismo.

| | Retorno medio | Dónde se cambia |
| --- | --- | --- |
| Cajas, colecciones, cápsulas y batallas | 90 % | `CASE_RETURN` en `lib/shop.js` |
| Tienda | 95 % (se vende por lo que vale sin la comisión) | `FEE` en `lib/store.js` |
| Upgrader | 95 % | `RETURN` en `lib/games/upgrader.js` |
| Crash | 95 % | `RETURN` en `lib/games/crash.js` |
| Plinko | 94–95 % | `HALVES` en `lib/games/plinko.js` |
| Ruleta | 93,3 % | `PAYS` en `lib/games/roulette.js` |
| Contratos | Según las skins, como en el juego; algunos dan beneficio | — |
| Bote | 100 % (entre jugadores) | — |

- El precio de cada caja es el valor medio de lo que contiene dividido entre 0,9, y cambia con el mercado. Si más del 10 %
  de los premios no tiene precio conocido, la caja no se puede abrir.
- Los contratos siguen las reglas del juego (10 skins del mismo grado, o 5 encubiertas por un cuchillo o guantes) y no
  tienen ningún coste añadido.
- Las skins compradas en la tienda no sirven para contratos: eligiendo las adecuadas, algunos dan beneficio seguro y se
  ganaría dinero sin límite. Comprar tampoco da experiencia.
- Blue gems (`lib/bluegems.js`): cada Case Hardened sale con un patrón al azar entre 1001, como en el juego, y cada arma tiene
  sus patrones buenos (entre el 0,8 % y el 4,6 % del total). Valve no los publica: son las listas de la comunidad, recopiladas por
  [SkinsBook](https://skinsbook.com/blog/cs2-blue-gem-patterns/) y con el mejor de cada arma según
  [Hotspawn](https://www.hotspawn.com/counter-strike/news/cs2-blue-gem-patterns-knife-guide). Skinport no distingue patrones, así que
  su precio es una estimación: ×500 el mejor, ×100 los de nivel 1 y ×20 los de nivel 2, dentro de los márgenes que da
  [CSDB](https://csdb.gg/guides/case-hardened-guide). El precio de las cajas ya cuenta con ellos. Ni la tienda ni el upgrader los
  dan, porque ahí la skin se elige al precio de una normal.
- Caja de agentes y caja souvenir: no existen en el juego, donde los agentes se conseguían con misiones y los souvenir salen de
  un paquete por mapa y torneo. Cada grado es 5 veces más raro que el anterior, como en las colecciones.
- Niveles (`lib/levels.js`): 1 XP por céntimo gastado o apostado (el bote y los contratos no cuentan). Las cajas gratis no dan
  experiencia. El nivel n se alcanza con 100·n² XP, hasta el 1.000.000 (`MAX_LEVEL`). Al subir se gana el 3 % de lo jugado (`LEVEL_RETURN`), que
  sumado al retorno de los juegos no llega al 100 %, y cada 24 horas se cobran 0,50 € por nivel. A partir del 150 (`LAST_REWARD`)
  se sigue subiendo, pero ya no se gana nada más: ni saldo, ni cajas de regalo, ni más paga diaria.
- Cajas de nivel (`lib/levelcases.js`): el premio máximo va de 15 € (nivel 5) a 2000 € (nivel 150). El contenido se elige
  con los precios del momento, así que cambia con ellos y nunca supera ese máximo. Para usarlas en una batalla contra
  usuarios, todos deben tener listas las mismas.
- Granja de criptos (`LEVELS` en `lib/farm.js`): es la excepción, porque da beneficio a quien vuelve cada día. Cada nivel se amortiza
  en 20 días, y como se para al llenarse, sin entrar no se acumula más de un día. No da experiencia.

  | Nivel | Cuesta | Produce al día |
  | --- | --- | --- |
  | 1 | 3000 € | 150 € |
  | 2 | +4000 € | 350 € |
  | 3 | +6000 € | 650 € |
  | 4 | +10 000 € | 1150 € |
  | 5 | +17 000 € | 2000 € |
- Cajas de regalo: `GIFTS` en `lib/levels.js`.
- Los bots de las batallas abren las mismas cajas con las mismas probabilidades, así que el retorno medio no cambia.
- ¿Más cara o más barata? (`lib/games/hilo.js`): cada acierto da 0,05 € por racha, hasta 0,50 €, con un máximo de 20 € al
  día por cuenta. No da experiencia.
- La gallina (`lib/games/gallina.js`): 0,05 € por obstáculo a partir del undécimo. No tiene límite diario, pero la
  dificultad crece hasta que es imposible seguir. El navegador envía las pulsaciones y el servidor repite la partida con
  las mismas reglas (`public/games/gallina-sim.mjs`) para calcular la puntuación.
- Caja inicial: las probabilidades y el precio máximo de cada grado están en `STARTER_TIERS` (`lib/levelcases.js`). Las skins
  se eligen con los precios del momento, y el nombre y la imagen están en `data/starter-case.json`.
- En las batallas 2 contra 2 cuenta la suma del equipo, y el premio se divide al 50 % entre los dos ganadores. Las skins que
  no caben en la mitad de ninguno se venden a su precio y se reparten en saldo. Lo que le toque a un bot se pierde.
- El premio de una batalla se entrega cuando termina de verse, para que el inventario no delate antes quién gana.
- Token dorado de las batallas (`TOKEN_PRICE` en `lib/games/battles.js`): cuesta ×1,3. En cada caja oficial de pago con cuchillos o
  guantes sale con su misma probabilidad y da uno de ellos en esa tirada. Con él se recupera de media el 89 % de lo pagado,
  aunque en algunas cajas llega al 114 %.
- Las batallas admiten hasta 1000 cajas (`MAX_ROUNDS` en `lib/games/battles.js`): cada una se guarda entera en un solo
  documento de MongoDB, que no puede pasar de 16 MB.

Las rondas de crash y del bote viven en memoria. Si el servidor se reinicia con una a medias, al arrancar se devuelve a
cada uno su apuesta. Por eso la web debe correr en **un solo proceso**: con pm2, en modo `fork` (el normal), no `cluster`.

## MongoDB

- Corre en el contenedor `simulador-cajas-mongo`, en el puerto **27018** (se cambia con `MONGO_PORT`) y solo es
  accesible desde la propia máquina. Los datos están en un volumen de Docker.
- Imagen `mongo:4.4.18`: es la última versión que arranca en una Raspberry Pi 4. Las siguientes exigen ARMv8.2-A.
- El usuario y la contraseña de `.env` solo se aplican la primera vez que se crea el volumen.
- Copia de seguridad:
  `docker exec simulador-cajas-mongo sh -c 'mongodump -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --archive --gzip' > copia.gz`

## Precios

Salen de la API pública de [Skinport](https://docs.skinport.com/) y se renuevan una vez al día (`TTL` en
`lib/prices.js`). Se muestra la oferta más barata en el momento de la descarga. Si no hay ofertas, o solo alguna suelta con un precio disparatado, se muestra el precio
de referencia de Skinport precedido de `≈`.

Skinport limita las peticiones por IP (todos los equipos de la misma red suelen compartirla). Si responde con un error se
espera lo que pida y mientras tanto se usan los últimos precios conocidos: los de `data/prices-cache.json` (copia local) o,
en una instalación nueva, los de `data/prices-seed.json`. Esta última se renueva con `npm run update-seed`.

## Ver en 3D y en CS2

`lib/inspect.js` crea un enlace de inspección con los datos del objeto (arma, acabado, float, patrón y StatTrak™). Sirve para los
dos sitios, sin que la skin tenga que existir en Steam:

- **3D** (`public/viewer.js`): el [visor de ChainSkins](https://github.com/ChainSkins/cs2-3d-viewer) incrustado. Los modelos se
  descargan de su web al abrir la ventana (unos 18 MB la primera vez), y siempre lleva su marca de agua. Si no responde, o no tiene
  el objeto (los cuchillos sin acabado, por ejemplo), se queda la imagen normal.
- **CS2**: necesita Steam y el juego instalados. Con el juego cerrado, el enlace solo lo abre, y hay que volver a pulsar cuando
  sale el menú. En móviles no aparece el botón.

Las skins que aún no han salido (las de una caja o la tienda) no tienen float ni patrón, así que se ve un ejemplo.

## Actualizar las cajas

Cuando Valve publique una caja, colección o cápsula nueva:

```bash
npm run update-data
```

Descarga los datos (también los de agentes y souvenir) de [ByMykel/CSGO-API](https://github.com/ByMykel/CSGO-API) y regenera `data/cases.json`.

## API

Las rutas marcadas con 🔒 requieren sesión, y las marcadas con 🛡️, además, el rol `admin`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/cases` | Cajas, colecciones y cápsulas con su precio |
| GET | `/api/cases/:id` | Contenido con el rango de precios de cada skin, precio y probabilidades |
| POST 🔒 | `/api/cases/:id/open` | Abre. Body: `{ count: 1-10, free, quick }` (`free`: gasta las de regalo; `quick`: sin animación). Cajas de nivel: `nivel-5`… |
| POST | `/api/auth/register` | Body: `{ email, username, password }` |
| POST | `/api/auth/login` | Body: `{ login, password }` (`login`: correo o usuario) |
| POST | `/api/auth/logout` | Cierra la sesión |
| GET | `/api/auth/me` | Usuario actual o `null` |
| POST 🔒 | `/api/account/username` | Body: `{ username }` |
| POST 🔒 | `/api/account/password` | Body: `{ current, password }`. Cierra las demás sesiones |
| PUT, DELETE 🔒 | `/api/account/avatar` | Cambia o quita la foto. Body: JPEG de hasta 512×512 y 200 KB |
| GET | `/api/avatars/:id` | Foto de perfil |
| GET 🔒 | `/api/inventory` | Inventario con precios actuales |
| POST 🔒 | `/api/inventory/sell` | Vende. Body: `{ uids }` o `{ all: true }` |
| POST 🔒 | `/api/level/claim`, `/api/level/daily` | Cobra las recompensas de nivel o la paga diaria |
| POST 🔒 | `/api/level/open-all` | Abre todas las cajas de nivel listas |
| POST 🔒 | `/api/farm/collect` | Recoge lo que ha producido la granja |
| POST 🔒 | `/api/farm/upgrade` | Compra la granja o la mejora. Body: `{ level }` (el siguiente al que se tiene) |
| GET | `/api/players` | Los 50 jugadores con más skins |
| GET | `/api/players/:id` | Perfil público: nivel, tamaño del inventario y colección |
| POST 🔒 | `/api/collection/add`, `/api/collection/remove` | Body: `{ uids }` y `{ uid }` |
| POST 🔒 | `/api/stats/reset` | Pone a cero las estadísticas (cajas abiertas y gastado) |
| POST 🔒 | `/api/chat` | Envía un mensaje al chat. Body: `{ text }` (máximo 300 caracteres) |
| GET | `/api/store` | Skins a la venta, de 60 en 60. Query: `q`, `kind` (`skin`, `gold`, `souvenir`, `agent` o `sticker`), `sort` (`cheap` o `expensive`), `from` |
| POST 🔒 | `/api/store/buy` | Compra una. Body: `{ id, stattrak, wearShort, cost }` (`cost`: el precio que se ha visto) |
| GET | `/api/inspect` | Datos para ver un objeto en 3D y su enlace de CS2. Query: `id`, `float`, `pattern`, `stattrak`, `wearShort` (sin `float`, un ejemplo de ese desgaste) |
| GET | `/api/upgrader/targets` | Objetivos posibles. Query: `value`, `factor`, `q` |
| POST 🔒 | `/api/upgrader` | Body: `{ uids, target: { id, stattrak, wearShort }, offset: 0-1 }` |
| POST 🔒 | `/api/contract/preview`, `/api/contract` | Body: `{ uids }` |
| POST 🔒 | `/api/roulette` | Body: `{ uids, color: red, black o green }` |
| POST 🔒 | `/api/crash/bet`, `/api/crash/cashout` | Body de bet: `{ amount, auto }` |
| GET | `/api/plinko` | Multiplicadores de cada tablero |
| POST 🔒 | `/api/plinko` | Body: `{ amount, balls: 1-100, rows: 8, 12 o 16, risk: low, medium o high }` (`amount`: € por bola) |
| POST 🔒 | `/api/gallina/start`, `/api/gallina/finish` | Empieza y termina una partida. Body de finish: `{ seed, flaps }` |
| POST 🔒 | `/api/hilo`, `/api/hilo/guess` | Partida actual y respuesta. Body de guess: `{ round, higher }` |
| POST 🔒 | `/api/jackpot/deposit`, `/api/jackpot/withdraw` | Body de deposit: `{ uids }` |
| GET | `/api/battles/:id` | Resumen de una batalla |
| POST 🔒 | `/api/battles` | Crea una batalla. Body: `{ boxes: [id], seats: 2-5, bots, low, teams, token }` |
| POST 🔒 | `/api/battles/:id/join`, `/api/battles/:id/leave` | Entrar o salir. Body de join en las de equipos: `{ team: 0 o 1 }` |
| POST 🔒 | `/api/battles/:id/bot` | Pone un bot en un hueco; solo quien la creó. Body: `{ seat }` |
| POST 🔒 | `/api/battles/:id/recreate` | Crea otra batalla igual que una terminada o cancelada. Devuelve su `id` |
| GET 🛡️ | `/api/admin/users` | Usuarios y su rol. Query: `q` (parte del nombre o correo completo) |
| POST 🛡️ | `/api/admin/users/:id/admin` | Le da el rol `admin` |
| GET 🛡️ | `/api/admin/items` | Skins para las cajas personalizadas. Query: `q`, `rarity` |
| POST 🛡️ | `/api/admin/cases` | Crea una caja. Body: `{ name, items: [id], odds: { grado: peso }, image: id de una caja o skin }` |
| GET 🛡️ | `/api/admin/cases/:id` | Skins, pesos e imagen de una caja personalizada |
| PUT 🛡️ | `/api/admin/cases/:id` | Edita una caja personalizada. Body: el mismo que al crearla |
| DELETE 🛡️ | `/api/admin/cases/:id` | Elimina una caja personalizada |
| GET | `/api/live/:topic` | Estado en directo (SSE): `crash`, `jackpot`, `battles`, `battle:<id>`, `feed`, `chat`. Admite varios temas separados por comas |
