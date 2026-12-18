# Simulador de cajas CS2

Web hecha con Node.js + Express que simula la apertura de cajas de Counter-Strike 2.

## Uso

Requiere Node.js 20.19 o superior y Docker.

```bash
cp .env.example .env      # y rellena MONGO_PASSWORD (openssl rand -hex 24) y, si quieres, GEMINI_API_KEY y RESEND_API_KEY
docker compose up -d      # MongoDB
npm install
npm start                 # http://localhost:4000 (PORT en .env)
```

`npm run dev` reinicia el servidor al cambiar archivos.

## Características

- 44 cajas, 47 colecciones de armas y 242 cápsulas de pegatinas. Probabilidades oficiales de Valve en las cajas
  (79,92 % / 15,98 % / 3,2 % / 0,64 % / 0,26 %) y 10 % de StatTrak™. En colecciones y cápsulas cada grado es 5 veces más
  raro que el anterior. Float real dentro del rango de cada skin. Todos los sorteos se hacen en el servidor (`crypto`).
- Cuentas con foto de perfil opcional, y vista para cambiar el nombre, la foto y la contraseña. El correo y el
  nombre de usuario son únicos (el nombre, sin distinguir mayúsculas): no se puede registrar ni cambiar a uno que ya esté en uso.
- Cuentas de usuario con saldo ficticio, inventario (máximo 1500 objetos) y estadísticas en MongoDB.
- Venta de skins a su precio actual de mercado.
- **Niveles**: jugar da experiencia y cada nivel da saldo, hasta el 150. El nivel no baja aunque se pierda todo; solo con
  el **prestigio**, que desde el 150 permite volver al 0 a cambio de una estrella y una pequeña mejora permanente.
- **Cajas de nivel**: 16 cajas gratis (niveles 5, 10, 20… 150), cada una con su espera de 24 horas. Se abren sueltas, todas
  a la vez o en una batalla.
- **Cajas de regalo** al subir de nivel: Kilowatt cada 5, Dreams & Nightmares cada 10, CS:GO Weapon Case 3 cada 50 y
  Operation Bravo cada 100.
- **Colección personal** pública (sin límite de skins, que no se pueden vender ni apostar) con el nivel y el tamaño del
  inventario de cada jugador.
- Las colecciones que repiten el contenido de una caja no se ofrecen (`repeatsCase` en `lib/catalog.js`), pero se usan
  en los contratos de mejora.
- **Caja inicial** gratuita, hasta 1500 aperturas cada 24 horas (la ventana empieza con la primera). Casi siempre da skins de 0,03 a 0,05 €, nunca más de 5 €, y no da
  experiencia.
  Tiene un botón para abrir de golpe las que caben en el inventario o abrir todas las que quedan y venderlo todo.
- **Vender al abrir**: en todas las cajas menos la inicial se eligen los grados que se venden solos al abrirlas, a su precio.
- Minijuegos: upgrader (sin límite de skins), contratos de mejora, crash, plinko, ruleta (con skins o saldo), bote y batallas de cajas (contra
  usuarios o bots, con las cajas que se quiera).
- **Tienda** (`#/store`): cualquier skin, agente o pegatina del catálogo a precio de mercado más un 5 %, directa al inventario.
- **Cajas especiales**: una con los 63 agentes y otra con todas las skins souvenir.
- **Blue gems**: los patrones de las Case Hardened casi todos azules se distinguen en toda la web, tienen su filtro en el
  inventario y valen de 20 a 500 veces más. Salen con la probabilidad real de su patrón.
- **Ver en 3D y en CS2**: el botón «Ver» de cada tarjeta (o la tarjeta entera, donde no sirve para elegirla) abre el modelo 3D
  con su float y su patrón, y desde ahí se puede abrir esa misma skin en el juego.
- **Granja de criptos** (`#/farm`): se paga una vez y produce saldo hasta llenarse, a las 24 horas. Tiene diez niveles.
  Desde el 7 se puede elegir minar una de las criptomonedas de Mi vida en vez de euros: al recoger, lo producido se convierte en
  esa moneda al precio del momento con un extra (5 % Bitmoneda, 10 % Éter, 20 % SkinCoin) y va a la cartera de Mi vida.
- **Ganar saldo** (`#/earn`): racha de días (al séptimo, una caja), tres misiones al día y tres a la semana, y trabajos por turnos
  de 1, 4 u 8 horas reales con siete puestos, de repartidor a dueño de un equipo de esports. Como mucho se trabajan 8 horas al día
  (si se deja un turno el mismo día, esas horas se recuperan). El menú avisa de cuántas cosas hay para cobrar.
- **Enviar saldo**: desde el perfil de otro jugador se le puede mandar saldo con un mensaje opcional. También desde el perfil
  propio, con un buscador que va sugiriendo jugadores según se escribe su nombre. Le llega un aviso en la web y,
  si no la tiene abierta, un correo al momento con quién se lo ha mandado, cuánto y el mensaje (`transferReceived` en `lib/mail.js`;
  se considera que está si su navegador ha preguntado por avisos en los últimos 2 minutos). Hace falta tener el correo confirmado y
  se puede desactivar en Mi cuenta. En el perfil propio sale lo enviado y recibido últimamente.
- **Mi vida** (`#/life`): cada jugador tiene un personaje que quiere forrarse con lo que le apasiona, CS2 y las skins. Se personaliza
  (piel, pelo, ropa y un complemento) y la IA puede hacerle un retrato: una persona ficticia con esos rasgos delante de su casa
  (hasta 3 al día, ver «IA»). Sale en su perfil público con su casa, su coche, su reloj, su collar, su patrimonio y un título según
  lo rico que es. Desde ahí se invierte en tres criptomonedas (Bitmoneda, Éter y SkinCoin, de menos a más volátil) y se compran
  casas, coches y relojes de verdad, con su foto (24 vehículos: coches de calle como el Dacia Sandero, el Fiat 500, el Toyota Corolla o
  el SEAT León, y de lujo como el Porsche 911 GT3, el Ferrari SF90 o el Bugatti Chiron; relojes de Casio, Tissot, TAG Heuer, Rolex, Audemars Piguet, Patek Philippe y Richard Mille; y en **Joyerías Zapatero**, 11 collares de verdad, de una cadena de oro de 18 quilates al collar de diamantes de Napoleón, el collar Patiala de Cartier o el diamante Hope): se pueden tener varios, se cambia cuál se usa y se venden por el 70 %. Al pulsar un coche, un reloj o un collar se abre su ficha en una ventana flotante, con la foto en grande,
  una descripción y sus datos (motor, potencia, referencia…), y desde ahí también se compra, se usa o se vende. La casa, el vehículo, el reloj y el collar
  que se usan suben el sueldo de los trabajos, hasta un 48 % en total.
- **Álbumes** (`#/albums`): un premio único por tener a la vez todas las skins de una colección del juego.
- **Quiz** (`#/quiz`): adivinar una skin por un trozo de su imagen, o su desgaste mirándola en 3D.
- **Mercado** (`#/market`): los jugadores se venden skins entre ellos, al precio que pongan.
- **Eventos** (`#/events`), en directo: un jefe semanal al que se le quita vida abriendo cajas entre todos, una skin buscada cada
  día con premio para el primero que la saque, y un torneo semanal.
- **Salón de la fama** (`#/hall`): las 50 skins más caras que han salido en la web.
- **Clanes** (`#/clans`): hasta 10 jugadores con bote común, misiones en grupo y guerras de 24 horas contra otros clanes. Se entra con un enlace o un código que solo ven el líder y los miembros a los que deje invitar.
- **Logros**: 28 insignias en el perfil de cada jugador.
- Batallas de 2 a 5 jugadores o por equipos (2 contra 2 y 4 contra 4), en las que gana quien más saca o quien menos, con token dorado opcional y
  enlace para invitar. Quien la crea puede llenar los huecos con bots, y cualquier batalla terminada se puede recrear con un
  botón, a los precios del momento, hasta que se borra (24 horas).
- Panel **En directo** a la izquierda de todas las vistas (en pantallas estrechas, arriba) con lo que saca cada usuario en
  el momento. De las armas solo salen las de grado restringido (moradas) para arriba y las blue gem; pegatinas, agentes y
  resultados de los juegos, todos. Guarda las últimas 40 jugadas en memoria (`lib/feed.js`).
- **Sugerencias** (`#/suggestions`): los usuarios envían ideas para la web (como mucho 5 al día) y ven en qué han quedado.
  Los administradores las leen en su panel, las marcan como añadidas o descartadas y pueden responderlas: la respuesta sale
  debajo de la sugerencia, en el apartado de quien la envió, y le llega un aviso.
- **Chat** entre jugadores en un desplegable abajo a la derecha, en todas las vistas. Todos pueden leerlo, pero para escribir
  hay que iniciar sesión. Guarda los últimos 50 mensajes en memoria (`lib/chat.js`) y limita los que se envían seguidos.
- **Asistente con IA**: otro desplegable junto al chat para preguntar dudas sobre la web, también sin cuenta. Lo que sabe
  sale de las secciones «Características» y «Economía» de este README (`lib/ai.js`).
- **La gallina**: juego de habilidad gratis y sin límite, en el que se gana saldo a partir del undécimo obstáculo.
  Se puede ampliar para que ocupe toda la web.
- **¿Más cara o más barata?**: juego gratis e infinito para ganar saldo adivinando precios de skins.
- **Administración** (`#/admin`): los usuarios con rol `admin` crean, editan y eliminan cajas personalizadas y dan el rol a otros.
  También envían un **aviso a todos** los que están en la web (con o sin sesión), que sale en grande a pantalla completa, para
  cosas importantes como un reinicio. Lo ven también quienes entren en los minutos que elijan, y se puede retirar
  (`lib/broadcast.js`, en memoria).

## IA

Usa [Google Gemini](https://ai.google.dev/), que tiene un plan gratuito: basta con poner la clave de
[Google AI Studio](https://aistudio.google.com/apikey) en `GEMINI_API_KEY` del `.env` y reiniciar. Sin ella, el asistente
avisa de que no está disponible y no sale el botón de las cajas. `GEMINI_MODEL` cambia los modelos, separados por comas:
si uno no responde, se prueba el siguiente (por defecto, `gemini-3.5-flash-lite,gemini-3.1-flash-lite`). Mejor nombres
concretos que alias como `gemini-flash-latest`, que puede tardar más de un minuto en contestar.

- **Asistente** (`lib/ai.js`, `public/ai.js`): responde dudas sobre la web. La conversación dura lo que la pestaña.
- **Caja con IA** (`#/admin`): la IA elige tema, nombre, skins y probabilidades entre unas 240 skins con precio, dibuja la
  imagen y rellena el formulario. La caja no se crea hasta pulsar «Crear caja», así que se puede retocar antes. Se le pueden
  dar instrucciones (opcional), como «AWP azules por debajo de 50 € y un Doppler de premio gordo»: con ellas, antes elige
  cómo filtrar el catálogo para que estén las skins que se piden.
- **Imagen con IA** (`lib/caseart.js`): los modelos de imagen de Gemini no tienen plan gratuito, así que la IA elige colores,
  estampado y un emblema, y la caja se dibuja en SVG. Del emblema solo pasan formas básicas (nada de scripts ni enlaces) y
  las imágenes se sirven sin poder ejecutar nada. Con `GEMINI_IMAGE_MODEL` (de pago) la dibuja ese modelo. Se guardan en
  MongoDB; las que no se usan en ninguna caja se borran al día siguiente.
- **Retrato del personaje** (`lib/portrait.js`): en Mi vida, la IA crea una foto de una persona ficticia con la piel, el pelo
  y su color, la ropa y su color y el complemento elegidos, delante de la casa que se usa. Se hace
  con [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) (modelo FLUX.1 schnell) si están
  `CLOUDFLARE_ACCOUNT_ID` y `CLOUDFLARE_API_TOKEN`: su plan gratuito da 10.000 neuronas al día y cada retrato gasta unas 43
  (unos 230 al día). Si no están, se acaba el cupo del día (se renueva a las 00:00 UTC) o falla, se usa
  [Pollinations](https://pollinations.ai), gratis y sin clave: solo se le manda la descripción del aspecto, ningún dato del
  jugador. Su plan gratuito hace una imagen cada 45 s para todo el servidor y le pone su marca de agua, así que los retratos van
  de uno en uno; si hay cola y no da tiempo, se avisa de cuántos segundos esperar. Con `POLLINATIONS_API_KEY` (la clave secreta `sk_…` de
  enter.pollinations.ai/keys) se usa su API de pago `gen.pollinations.ai` con `POLLINATIONS_MODEL` (por defecto
  `tongyi-mai/z-image-turbo`, unos 0,004 $ por imagen): sin espera ni marca de agua. Si la clave no vale o se queda sin
  saldo, se avisa en la consola y se vuelve al modo gratuito durante una hora. Si hay `GEMINI_IMAGE_MODEL` se prueba antes Gemini (de pago); si su
  clave no tiene cupo, se usa Pollinations. Cada jugador puede hacer 3 al día (`PORTRAITS_PER_DAY` en `lib/life.js`); si
  falla, no cuenta. `PORTRAITS=off` quita el botón. Se guarda uno por jugador en MongoDB (colección `portraits`) y el nuevo sustituye al anterior.

## Correos

Se envían con [Resend](https://resend.com) por su API HTTP, sin ningún paquete más (`lib/mailer.js`). En el `.env`:
`RESEND_API_KEY`, `MAIL_FROM` (remitente, de un dominio verificado en Resend) y `MAIL_REPLY_TO` (a dónde van las
respuestas). Los enlaces usan `PUBLIC_URL`. Sin la clave la web funciona igual: no se envía nada y se escribe en la
consola qué se habría enviado, con sus enlaces, para probar en local. Las plantillas están en `lib/mailtemplates.js`.

- **Cuenta** (llegan siempre): confirmar el correo al registrarse o al cambiarlo (el enlace caduca en 48 horas),
  bienvenida al confirmarlo por primera vez y enlace para restablecer la contraseña (`#/forgot`, caduca en 1 hora y
  cierra todas las sesiones). Los enlaces son de un solo uso y en la base de datos solo se guarda su hash (`mailTokens`).
- **Seguridad** (llegan siempre): contraseña cambiada, correo cambiado (a la dirección anterior) e inicio de sesión desde
  un navegador nuevo. Cada navegador lleva un identificador en la cookie `cajas_device`; la cuenta recuerda los 10 últimos.
- **Moderación** (llegan siempre): cuenta bloqueada, con el motivo, y rol de administrador. Una cuenta bloqueada no puede
  entrar: se cierran sus sesiones y se retiran sus anuncios del mercado. Los administradores no se pueden bloquear.
- **Sugerencias nuevas** (llegan siempre, solo a los administradores): cada uno recibe la sugerencia en cuanto se envía,
  menos el que la ha escrito.
- **Avisos mientras no está** (se eligen en Mi cuenta): respuestas a sus sugerencias, ventas en el mercado, cambios en
  su clan (expulsión, permiso de invitar, pasar a ser líder, reto de guerra) y granja llena. Salen de `notify()` y se
  guardan en `mailQueue`; si el navegador los recoge, se borran de ahí. Si no ha pasado por la web en 10 minutos, se
  juntan en un solo correo, como mucho uno cada 3 horas, y solo con el correo confirmado. Cada uno lleva un enlace para
  darse de baja y la cabecera `List-Unsubscribe`.

## Tarjeta al compartir

Al compartir la web en WhatsApp, Discord, etc. sale una tarjeta con su logo (`public/share.jpg`), y en las invitaciones a
batallas, otra con dos espadas (`public/share-battle.jpg`) y los datos de la batalla. Las invitaciones a un clan
(`/clan/<código>`) llevan una bandera (`public/share-clan.jpg`) con el nombre del clan y sus miembros. Se generan en `lib/share.js` y necesitan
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

Salvo los contratos y lo que se cobra por entrar cada día (granja, misiones, trabajos…), nada devuelve de media más de lo que cuesta, para
que no se pueda ganar dinero repitiendo lo mismo.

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
  | 6 | +24 000 € | 3200 € |
  | 7 | +36 000 € | 5000 € |
  | 8 | +50 000 € | 7500 € |
  | 9 | +70 000 € | 11 000 € |
  | 10 | +100 000 € | 16 000 € |

  Desde el nivel 7 (`COIN_FROM`), minar una criptomoneda da un extra (`COIN_BONUS`): se cobra en una moneda cuyo precio oscila
  alrededor de su base, así que de media gana ese extra menos el 1 % de comisión al venderla, a cambio del riesgo.
- Cajas de regalo: `GIFTS` en `lib/levels.js`.
- Prestigio (`PRESTIGE_BONUS` en `lib/levels.js`): cada uno suma un 10 % a la paga diaria y a los trabajos, hasta cinco. Las recompensas de
  nivel se vuelven a ganar, porque son el 3 % de lo que se juega; las cajas de regalo, no.
- Saldo sin apostar. Nada de esto da experiencia:

  | | Da | Dónde se cambia |
  | --- | --- | --- |
  | Racha | 1, 2, 4, 6, 10 y 15 €, y una Operation Bravo el séptimo día | `lib/streak.js` |
  | Misiones | 35–40 € al día y 225 € a la semana | `lib/missions.js` |
  | Trabajos | De 1 a 24 € por hora según el puesto; un 15 % más en el turno de 4 horas y un 30 % en el de 8, y hasta un 38 % más por las propiedades de Mi vida. 8 horas al día como mucho | `lib/jobs.js` |
  | Quiz | 0,10 € por racha, hasta 1 € por acierto y 20 € al día | `lib/games/quiz.js` |
  | Álbumes | El 10 % de lo que vale la colección, de 5 a 500 €, una vez cada uno | `lib/albums.js` |

  Las skins compradas no cuentan para los álbumes: si no, bastaría con comprarlas, cobrar y venderlas.
- Mi vida (`lib/life.js`): las propiedades no producen nada; solo suben el sueldo (`PROPERTIES`) y se venden por el 70 % (`RESALE`).
  El precio de las criptomonedas (`COINS`) no se guarda: se calcula con una semilla, igual para todos, e imita el mercado real.
  Tiene ruido de minutos a meses (con ciclos alcistas y bajistas), rachas de volatilidad, monedas que se mueven juntas y desplomes
  y subidas bruscas de tamaño con cola larga. Más o menos, Bitmoneda se mueve un 5 % al día, Éter un 8 % y SkinCoin un 14 %. A la
  larga vuelve hacia su precio base, así que de media no se gana ni se pierde; comprar y vender cuesta un 1 % (`FEE`). La semilla
  se cambia con `CRYPTO_SEED` en `.env`. Nada de esto da experiencia.
- Envíos de saldo (`lib/transfer.js`): hace falta el nivel 10 (`LEVEL`, o haber hecho prestigio), como en el mercado, para que no
  sirva abrir cuentas solo para pasarle a la principal lo que se gana gratis. Como mucho 10.000 € al día por jugador (`DAILY`) y 1 €
  como mínimo. No hay comisión.
- Mercado (`lib/market.js`): la web se queda el 5 %. El precio tiene que estar entre el 80 y el 130 % del de mercado y hace falta el nivel 10:
  si no, serviría para juntar en una cuenta el saldo que se regala a otras. Las compradas antes en la tienda siguen sin valer para contratos.
- Jefe semanal (`lib/boss.js`): reparte el 4 % de su vida según el daño. Con el 90 % de las cajas y el 3 % de los niveles no llega al 100 %.
  El primero tiene 1000 € de vida; si cae, el siguiente tiene un 50 % más, y si no, un 40 % menos.
- Skin buscada (`lib/bounty.js`): 50 €, y 25 € más cada día que nadie la encuentra, hasta 300 €. Siempre es de una caja de menos de 4 €.
- Torneo (`lib/tournament.js`): 10 cajas iguales para todos y un intento. Se paga un 25 % más de lo que cuestan, que va al bote, y la web
  pone 50 € si compiten al menos dos. Se cierra el lunes a las 00:00.
- Clanes (`lib/clans.js`): crearlo cuesta 50 €. Las misiones y sus premios crecen con los miembros. Al bote no se puede aportar saldo, porque
  serviría para pasarlo de una cuenta a otra.
- Los días y las semanas cambian a medianoche con la hora del servidor (`lib/calendar.js`).
- Los bots de las batallas abren las mismas cajas con las mismas probabilidades, así que el retorno medio no cambia.
- ¿Más cara o más barata? (`lib/games/hilo.js`): cada acierto da 0,05 € por racha, hasta 0,50 €, con un máximo de 20 € al
  día por cuenta. No da experiencia.
- La gallina (`lib/games/gallina.js`): 0,05 € por obstáculo a partir del undécimo. No tiene límite diario, pero la
  dificultad crece hasta que es imposible seguir. El navegador envía las pulsaciones y el servidor repite la partida con
  las mismas reglas (`public/games/gallina-sim.mjs`) para calcular la puntuación.
- Caja inicial: las probabilidades y el precio máximo de cada grado están en `STARTER_TIERS` (`lib/levelcases.js`). Las skins
  se eligen con los precios del momento, y el nombre y la imagen están en `data/starter-case.json`.
- En las batallas por equipos cuenta la suma del equipo, y el premio se divide a partes iguales entre los ganadores. Las skins que
  no caben en la parte de ninguno se venden a su precio y se reparten en saldo. Lo que le toque a un bot se pierde.
- El premio de una batalla se entrega cuando termina de verse, para que el inventario no delate antes quién gana.
- Token dorado de las batallas (`TOKEN_PRICE` en `lib/games/battles.js`): cuesta ×1,3. En cada caja oficial de pago con cuchillos o
  guantes sale con su misma probabilidad y da uno de ellos en esa tirada. Con él se recupera de media el 89 % de lo pagado,
  aunque en algunas cajas llega al 114 %.
- Las batallas admiten hasta 1000 cajas (`MAX_ROUNDS` en `lib/games/battles.js`): cada una se guarda entera en un solo
  documento de MongoDB, que no puede pasar de 16 MB.

Las rondas de crash y del bote viven en memoria. Si el servidor se reinicia con una a medias, al arrancar se devuelve a
cada uno su apuesta. Por eso la web debe correr en **un solo proceso**: con pm2, en modo `fork` (el normal), no `cluster`.

Misiones, logros, jefe, skin buscada, salón de la fama y clanes no tocan los juegos: escuchan lo que estos anuncian (`lib/events.js`). Un
juego nuevo solo tiene que llamar a `emit`.

## Fotos de los coches, los relojes y los collares

Están en `public/cars/`, `public/watches/` y `public/necklaces/` y son de [Wikimedia Commons](https://commons.wikimedia.org), con licencia libre. En la web se enseña
debajo de cada una su autor y su licencia, con un enlace al archivo original (`photo` en `PROPERTIES` de `lib/life.js`).

| Reloj | Autor | Licencia |
| --- | --- | --- |
| Casio F-91W | Ashley Pomeroy | CC BY-SA 3.0 |
| Casio G-Shock DW-5600E | Simon Le Bon y Pittigrilli | Dominio público |
| Tissot PRX | Clyde94 | CC BY-SA 4.0 |
| TAG Heuer Carrera | Pinback66 | CC BY-SA 3.0 |
| Rolex Submariner | Dr.K. | CC BY-SA 3.0 |
| Rolex Daytona de oro | Alesili | CC BY-SA 3.0 |
| Audemars Piguet Royal Oak | OpaleHorse | CC BY-SA 4.0 |
| Patek Philippe Nautilus | Patek Philippe SA | CC BY-SA 4.0 |
| Richard Mille RM 030 | Y.Leclercq | CC BY-SA 4.0 |

| Collar | Autor | Licencia |
| --- | --- | --- |
| Colgante de topacio azul | Mauro Cateb | CC BY-SA 3.0 |
| Collar de perlas | tanakawho | CC BY 2.0 |
| Cadena forzada de oro de 18 quilates | W.carter | CC BY 4.0 |
| Cadena rolo de oro de 18 quilates | W.carter | CC BY 4.0 |
| Collar de lapislázuli con diamantes | W.carter | CC BY-SA 4.0 |
| Gargantilla de René Lalique | Museo Metropolitano de Arte | CC0 |
| Collar Hall de zafiros (Harry Winston) | prayitno | CC BY 2.0 |
| Collar de esmeraldas de Cartier | dbking | CC BY 2.0 |
| Collar de diamantes de Napoleón | Cliff | CC BY 2.0 |
| Collar Patiala de Cartier | SpeakingArch | CC BY-SA 4.0 |
| Diamante Hope | David Bjorgen | CC BY-SA 3.0 |

| Coche | Autor | Licencia |
| --- | --- | --- |
| SEAT Ibiza | Alexander Migl | CC BY-SA 4.0 |
| Volkswagen Golf | Vauxford | CC BY-SA 4.0 |
| BMW X5 | Vauxford | CC BY-SA 4.0 |
| Tesla Model S | Peteratkins | CC BY-SA 4.0 |
| Audi RS 6 Avant | Mr.choppers | CC BY-SA 3.0 |
| Mercedes-Benz Clase G | Julian Herzog | CC BY 4.0 |
| Porsche 911 GT3 | Alexander Migl | CC BY-SA 4.0 |
| Lamborghini Huracán | MrWalkr | CC BY-SA 4.0 |
| Ferrari SF90 Stradale | Alexandre Prevot | CC BY-SA 2.0 |
| Bugatti Chiron | Calreyn88 | CC BY-SA 4.0 |
| Dacia Sandero | Alexander-93 | CC BY-SA 4.0 |
| Fiat 500 | Ad Meskens | CC BY-SA 3.0 |
| Toyota Yaris | Vauxford | CC BY-SA 4.0 |
| Renault Clio | M 93 | CC BY-SA 3.0 DE |
| Peugeot 208 | M 93 | CC BY-SA 3.0 DE |
| Ford Focus | Vauxford | CC BY-SA 4.0 |
| SEAT León | Vauxford | CC BY-SA 4.0 |
| Toyota Corolla | Alexander Migl | CC BY-SA 4.0 |
| Kia Sportage | LuvsMG481 | CC BY-SA 4.0 |
| Hyundai Tucson | M 93 | CC BY-SA 3.0 DE |
| Mazda MX-5 | Negawa Ohashi | CC BY-SA 4.0 |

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
| POST 🔒 | `/api/cases/:id/open` | Abre. Body: `{ count: 1-10, free, quick, autoSell: [grado] }` (`free`: gasta las de regalo; `quick`: sin animación; `autoSell`: lo que salga de esos grados se vende al momento, salvo en la caja inicial). Cajas de nivel: `nivel-5`… |
| POST 🔒 | `/api/cases/starter/open-all` | Abre de golpe las cajas iniciales que caben en el inventario, sin pasar de las que quedan en 24 horas. Body: `{ sell }`: con `true`, abre todas las que quedan y lo vende todo |
| POST | `/api/auth/register` | Body: `{ email, username, password }` |
| POST | `/api/auth/login` | Body: `{ login, password }` (`login`: correo o usuario) |
| POST | `/api/auth/logout` | Cierra la sesión |
| GET | `/api/auth/me` | Usuario actual o `null` |
| POST 🔒 | `/api/account/username` | Body: `{ username }` |
| POST 🔒 | `/api/account/password` | Body: `{ current, password }`. Cierra las demás sesiones |
| PUT, DELETE 🔒 | `/api/account/avatar` | Cambia o quita la foto. Body: JPEG de hasta 512×512 y 200 KB |
| POST 🔒 | `/api/account/email` | Body: `{ email, password }`. El nuevo queda sin confirmar y al anterior le llega un aviso |
| POST 🔒 | `/api/account/verify-email` | Vuelve a mandar el correo para confirmar la dirección |
| POST 🔒 | `/api/account/email-prefs` | Body: `{ suggestions, market, clans, farm, transfers }` (true o false) |
| POST | `/api/auth/forgot` | Body: `{ email }`. Manda el enlace para elegir otra contraseña |
| POST | `/api/auth/reset` | Body: `{ token, password }`. Cierra todas las sesiones y entra |
| GET | `/api/email/verify` | Enlace del correo para confirmarlo. Query: `t` |
| GET, POST | `/api/email/unsubscribe` | Darse de baja de los avisos. Query: `u`, `k` |
| GET | `/api/avatars/:id` | Foto de perfil |
| GET 🔒 | `/api/inventory` | Inventario con precios actuales |
| POST 🔒 | `/api/inventory/sell` | Vende. Body: `{ uids }` o `{ all: true }` |
| POST 🔒 | `/api/level/claim`, `/api/level/daily` | Cobra las recompensas de nivel o la paga diaria |
| POST 🔒 | `/api/level/open-all` | Abre todas las cajas de nivel listas |
| POST 🔒 | `/api/level/prestige` | Vuelve al nivel 0 a cambio de un prestigio |
| POST 🔒 | `/api/earn/streak` | Cobra el premio de la racha de hoy |
| POST 🔒 | `/api/earn/mission` | Cobra una misión. Body: `{ id, weekly }` |
| POST 🔒 | `/api/earn/job`, `/api/earn/job/collect`, `/api/earn/job/quit` | Empieza un turno, lo cobra o lo deja. Body de job: `{ hours: 1, 4 u 8 }` |
| POST 🔒 | `/api/earn/farm/collect` | Recoge lo que ha producido la granja |
| POST 🔒 | `/api/earn/farm/upgrade` | Compra la granja o la mejora. Body: `{ level }` (el siguiente al que se tiene) |
| POST 🔒 | `/api/earn/farm/coin` | Elige qué mina la granja desde el nivel 7. Body: `{ coin }` (`btm`, `etr`, `skc` o `null` para euros) |
| GET 🔒 | `/api/transfer` | Últimos envíos de saldo hechos y recibidos, y cuánto se puede enviar aún hoy |
| POST 🔒 | `/api/transfer` | Envía saldo. Body: `{ to: id del jugador, amount: euros, message }` |
| GET | `/api/life/market` | Precio de las criptomonedas, su cambio en 24 horas y la gráfica (cada 15 minutos) |
| POST 🔒 | `/api/portraits` | Pide a la IA un retrato del personaje (hasta 3 al día). Tarda hasta un minuto |
| GET | `/api/portraits/:id` | Retrato de un jugador (imagen) |
| POST 🔒 | `/api/life/look` | Guarda el personaje. Body: `{ look: { skin, hair, hairColor, top, topColor, extra } }` (índices) |
| POST 🔒 | `/api/life/buy`, `/api/life/sell`, `/api/life/use` | Compra, vende o usa una propiedad. Body: `{ kind: house, car, watch o necklace, id }` (en use, `id: null` quita el reloj o el collar) |
| POST 🔒 | `/api/life/coin/buy`, `/api/life/coin/sell` | Compra o vende una criptomoneda. Body: `{ coin, amount }` en euros, o `{ coin, all: true }` para venderla toda |
| GET | `/api/players` | Los 50 jugadores con más skins |
| GET 🔒 | `/api/players/search` | Jugadores cuyo nombre contiene lo escrito, primero los que empiezan así (8 como mucho). Query: `q` |
| GET | `/api/players/:id` | Perfil público: nivel, prestigio, clan, logros, tamaño del inventario y colección |
| POST 🔒 | `/api/collection/add`, `/api/collection/remove` | Body: `{ uids }` y `{ uid }` |
| POST 🔒 | `/api/stats/reset` | Pone a cero las estadísticas (cajas abiertas y gastado) |
| POST 🔒 | `/api/notices` | Avisos pendientes del usuario; cada uno se entrega una vez |
| GET | `/api/ai` | Si la IA está configurada: `{ enabled }` |
| POST | `/api/ai/ask` | Pregunta al asistente. Body: `{ question, history: [{ role: user o model, text }], page }`. Máximo 20 cada 10 minutos por IP |
| POST 🔒 | `/api/chat` | Envía un mensaje al chat. Body: `{ text }` (máximo 300 caracteres) |
| GET | `/api/store` | Skins a la venta, de 60 en 60. Query: `q`, `kind` (`skin`, `gold`, `souvenir`, `agent` o `sticker`), `sort` (`cheap` o `expensive`), `from` |
| POST 🔒 | `/api/store/buy` | Compra una. Body: `{ id, stattrak, wearShort, cost }` (`cost`: el precio que se ha visto) |
| GET | `/api/market` | Anuncios, de 60 en 60. Query: `q`, `kind` (como en la tienda, y `gem`), `sort` (`new`, `deal`, `cheap` o `expensive`), `from`, `mine` |
| POST 🔒 | `/api/market/sell`, `/api/market/buy`, `/api/market/cancel` | Body: `{ uid, price }`, `{ id, cost }` y `{ id }` |
| GET 🔒 | `/api/albums`, `/api/albums/:id` | Colecciones con lo que se tiene de cada una |
| POST 🔒 | `/api/albums/:id/claim` | Cobra el premio de una colección completa |
| GET | `/api/hall` | Salón de la fama |
| POST 🔒 | `/api/tournament/enter` | Participa en el torneo. Body: `{ cost }` |
| GET | `/api/clans` | Todos los clanes y, con sesión, el propio |
| POST 🔒 | `/api/clans` | Crea un clan. Body: `{ name, tag, open }` |
| GET | `/api/clans/code/:code` | El clan de un enlace de invitación |
| POST 🔒 | `/api/clans/join`, `/api/clans/leave` | Body de join: `{ id }` o `{ code }` |
| POST 🔒 | `/api/clans/kick`, `/api/clans/open`, `/api/clans/share` | Solo el líder: expulsa, abre o cierra el clan y reparte el bote. Body: `{ id }` y `{ open }` |
| POST 🔒 | `/api/clans/inviter` | Solo el líder: deja o no a un miembro ver el código y el enlace para invitar. Body: `{ id, allow }` |
| POST 🔒 | `/api/clans/war`, `/api/clans/war/accept`, `/api/clans/war/decline` | Solo el líder. Body: `{ id, stake }` para retar a un clan, y `{ id }` de la guerra |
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
| POST 🔒 | `/api/quiz`, `/api/quiz/guess` | Pregunta actual y respuesta. Body: `{ mode: image o float }`, y en guess también `{ round, answer }` (posición de la opción) |
| POST 🔒 | `/api/jackpot/deposit`, `/api/jackpot/withdraw` | Body de deposit: `{ uids }` |
| GET | `/api/battles/:id` | Resumen de una batalla |
| POST 🔒 | `/api/battles` | Crea una batalla. Body: `{ boxes: [id], seats: 2-5, bots, low, teams, token }` |
| POST 🔒 | `/api/battles/:id/join`, `/api/battles/:id/leave` | Entrar o salir. Body de join en las de equipos: `{ team: 0 o 1 }` |
| POST 🔒 | `/api/battles/:id/bot` | Pone un bot en un hueco; solo quien la creó. Body: `{ seat }` |
| POST 🔒 | `/api/battles/:id/recreate` | Crea otra batalla igual que una terminada o cancelada. Devuelve su `id` |
| GET 🔒 | `/api/suggestions` | Las sugerencias propias |
| POST 🔒 | `/api/suggestions` | Envía una sugerencia. Body: `{ text }` (de 10 a 1000 caracteres, 5 al día) |
| GET 🛡️ | `/api/admin/broadcast` | El aviso a todos vigente |
| POST 🛡️ | `/api/admin/broadcast` | Envía un aviso a pantalla completa a todos. Body: `{ text, minutes: 5, 15, 30 o 60 }` |
| DELETE 🛡️ | `/api/admin/broadcast` | Retira el aviso; a quien lo tenga en pantalla se le cierra |
| GET 🛡️ | `/api/admin/suggestions` | Sugerencias de todos y cuántas hay pendientes. Query: `status` (`pending`, `done`, `rejected`; sin él, todas) |
| POST 🛡️ | `/api/admin/suggestions/:id` | Cambia su estado y avisa a quien la envió. Body: `{ status }` |
| POST 🛡️ | `/api/admin/suggestions/:id/reply` | Responde o cambia la respuesta, y avisa a quien la envió. Body: `{ text }` (vacío, la quita) |
| DELETE 🛡️ | `/api/admin/suggestions/:id` | Elimina una sugerencia |
| GET 🛡️ | `/api/admin/users` | Usuarios y su rol. Query: `q` (parte del nombre o correo completo) |
| POST 🛡️ | `/api/admin/users/:id/admin` | Le da el rol `admin` y le avisa por correo |
| POST 🛡️ | `/api/admin/users/:id/block` | Body: `{ blocked, reason }`. Al bloquear le avisa por correo |
| GET 🛡️ | `/api/admin/items` | Skins para las cajas personalizadas. Query: `q`, `rarity` |
| POST 🛡️ | `/api/admin/cases` | Crea una caja. Body: `{ name, items: [id], odds: { grado: peso }, image: id de una caja o skin, o dirección de una imagen de la IA }` |
| POST 🛡️ | `/api/admin/cases/ai` | La IA propone una caja (nombre, tema, skins, pesos e imagen) sin crearla. Body: `{ instructions }` (opcional) |
| POST 🛡️ | `/api/admin/cases/ai/image` | La IA dibuja una imagen de caja. Body: `{ name, theme, instructions }`, todo opcional |
| GET | `/api/case-images/:id` | Imagen de caja hecha por la IA |
| GET 🛡️ | `/api/admin/cases/:id` | Skins, pesos e imagen de una caja personalizada |
| PUT 🛡️ | `/api/admin/cases/:id` | Edita una caja personalizada. Body: el mismo que al crearla |
| DELETE 🛡️ | `/api/admin/cases/:id` | Elimina una caja personalizada |
| GET | `/api/live/:topic` | Estado en directo (SSE): `crash`, `jackpot`, `battles`, `battle:<id>`, `feed`, `chat`, `broadcast`, `world` (jefe, skin buscada y torneo). Admite varios temas separados por comas |
