# ROAM · Kinetic Travel Tracker

App web para registrar viajes y rutas, entre Wanderlog/Wandria y Been. Tiene mapa del mundo en plano y en globo 3D, países, regiones y provincias visitados, rutas en avión, tren o carretera con aeropuertos reales, una bitácora por días con fotos, un pasaporte de sellos e insignias, y una bucket list. El diseño es el del proyecto de Stitch "Minimalist Travel Map Tracker".

## Stack (todo gratuito)

| Pieza | Para qué |
| --- | --- |
| React + Vite + TypeScript + Tailwind v4 | Web estática e instalable (PWA), en Vercel |
| Funciones de Vercel (`api/`, en JavaScript) | Vistas previas al compartir (`share.js`, `og.js`), suscripción de calendario (`calendar.js`) y avisos en el móvil con un cron diario (`push.js`) |
| Supabase (Postgres + Auth + Storage) | Base de datos, cuentas (email y, si se activa, Google u otro proveedor OAuth) y fotos |
| MapLibre GL + OpenFreeMap | Mapas vectoriales y globo 3D, sin API key |
| Photon / Nominatim (OpenStreetMap) | Búsqueda de lugares y códigos ISO de región/provincia |
| OurAirports, ISO 3166-2 (Debian), Natural Earth | 249 países, 5.046 subdivisiones, 5.332 aeropuertos y fronteras |

## Arrancar

```bash
npm install
npm run dev
```

Sin `.env.local` la app arranca en **modo demo**: entra con cualquier email y verás datos de ejemplo guardados en el navegador.

## Conectar Supabase

1. Crea un proyecto gratuito en [supabase.com](https://supabase.com).
2. Copia `.env.example` como `.env.local` y pon la *Project URL* y la *anon key* (Project Settings → API).
3. En Authentication → URL Configuration, pon `http://localhost:5173` como Site URL (y tu dominio cuando despliegues).
4. Carga el esquema, la seguridad (RLS) y los datos de referencia:

```bash
npx supabase login
npx supabase link --project-ref TU_REF
npx supabase db push --include-seed
```

Para activar OAuth: habilita el proveedor en Supabase → Authentication → Providers y añádelo a `VITE_OAUTH_PROVIDERS` (por ejemplo, `google`). La pantalla de entrar enseña un botón «Continuar con…» por cada uno.

### Entrar con Google

1. [Google Cloud Console](https://console.cloud.google.com) → crea un proyecto → **APIs y servicios → Pantalla de consentimiento de OAuth**: tipo *Externo*, nombre «ROAM», tu email, el dominio de la web y los enlaces a `/privacidad` y `/terminos`. Publica la app (si se queda en *Prueba*, solo entran los usuarios de prueba).
2. **Credenciales → Crear credenciales → ID de cliente de OAuth** → *Aplicación web*. En *URI de redirección autorizados* pon `https://TU_REF.supabase.co/auth/v1/callback`.
3. Copia el *ID de cliente* y el *Secreto* en Supabase → Authentication → Providers → **Google** y actívalo.

Después, en Vercel pon `VITE_OAUTH_PROVIDERS=google` (Production y Preview) y vuelve a desplegar. En Supabase → Authentication → URL Configuration, la *Site URL* y `https://tu-dominio/**` en *Redirect URLs* (ya estaban para el email). Si alguien ya tenía cuenta con el mismo email, Supabase une las dos formas de entrar en la misma cuenta.

## Publicar en Vercel

1. En [vercel.com](https://vercel.com) → **Add New → Project** → importa el repositorio `Serwii01/roam` de GitHub. Vercel lee `vercel.json` (Vite, `npm run build`, carpeta `dist`, Node 22) y no hay que tocar nada más.
2. Antes de pulsar **Deploy**, abre **Environment Variables** y añade (para *Production* y *Preview*):

   | Variable | Valor |
   | --- | --- |
   | `VITE_SUPABASE_URL` | `https://xrjalgaekawkuhmcrmmm.supabase.co` |
   | `VITE_SUPABASE_ANON_KEY` | tu clave `sb_publishable_…` (nunca la *secret*) |
   | `VITE_LEGAL_NAME` | tu nombre |
   | `VITE_LEGAL_EMAIL` | tu email de contacto |
   | `VITE_CONTACT_EMAIL` | el mismo email (lo recibe Nominatim) |

   Si falta alguna de las dos de Supabase, la web muestra «ROAM no está configurado» en vez de arrancar en modo demo.
3. **Deploy.** Al terminar tendrás una URL como `https://roam-xxxx.vercel.app`.
4. En Supabase → **Authentication → URL Configuration**: pon esa URL como **Site URL** y añade en **Redirect URLs** `https://roam-xxxx.vercel.app/**`.
5. Cada `git push` a `main` vuelve a desplegar automáticamente.

> El plan gratuito *Hobby* de Vercel es para uso no comercial: perfecto para la beta. Si algún día cobras, pasa a *Pro* o muévelo a Cloudflare Pages (el proyecto ya incluye `public/_headers` y `_redirects`, pero las funciones de `api/` y el cron son de Vercel: habría que adaptarlos).

## App para Android e iOS (PWA)

ROAM se instala como app desde el navegador, sin tiendas:

- **Android (Chrome, Edge, Samsung Internet):** aparece el aviso «Instala ROAM en tu móvil» con el botón **Instalar app** (también en *Perfil y ajustes*), o menú ⋮ → *Instalar aplicación*.
- **iPhone / iPad (Safari):** Compartir → *Añadir a pantalla de inicio*. La app explica los pasos.

Qué incluye (`vite-plugin-pwa`, configurado en `vite.config.ts`):

- Manifiesto con nombre, colores, accesos directos (nuevo viaje, bitácora, pasaporte) e iconos normales y *maskable*.
- Iconos, `apple-touch-icon` y pantallas de arranque de iOS generados en cada build a partir de `public/favicon.svg` (`pwa-assets.config.ts`).
- Service worker que guarda la app para abrirla sin conexión; los datos de `/geo`, `/data`, banderas, avatares y teselas del mapa se guardan a medida que se usan. Supabase siempre va a la red.
- Aviso «Hay una versión nueva de ROAM» con botón **Actualizar** (no recarga sola para no perder un viaje a medio editar).

### Calendario

En la página de cada viaje, la tarjeta **Calendario** genera un archivo `.ics` (`src/lib/calendar.js`) con las fechas del viaje, los trayectos (con hora y aviso antes de salir si la tienen), los alojamientos (estancia, entrada y salida) y el plan de cada día. En iPhone se abre Calendario; en Android y ordenador se descarga el archivo. Las horas no llevan zona horaria: salen tal cual (la hora local del billete).

**Suscripción** (Perfil y ajustes → *Calendario de tus viajes*): un enlace secreto `/cal/<token>.ics` que Calendario de iPhone, Google Calendar u Outlook consultan solos cada pocas horas, con los viajes del último año y los próximos. Lo sirve la función de Vercel `api/calendar.js`, que lee los datos con la clave pública a través de `calendar_feed()` (migración `20261025000000_calendar_feed.sql`): sin un token válido no devuelve nada, y «Cambiar enlace» invalida el anterior. El calendario se arma con el mismo `src/lib/calendar.js` que el botón del viaje (en JavaScript para que Vercel no tenga que compilarlo).

### Día a día en Google Maps

Cada día del plan con sitios tiene el botón «Ruta del día en Google Maps» (`src/lib/googleMaps.ts`): abre Google Maps (la app en el móvil) con los sitios en el orden del plan como ruta a pie; con un solo sitio, su ficha. Los sitios se buscan por nombre, ciudad y país para que Google los reconozca; con más de 11 (el límite de Google) la ruta se parte en varias.

### Avisos en el móvil

Todos los tipos de aviso vienen activados, pero el navegador exige dar permiso con un toque: la app lo propone al entrar (`src/components/PushPrompt.tsx`; con «Ahora no», otra vez a la semana) y después mantiene sola la suscripción de ese móvil. En iPhone, solo con la app instalada (iOS 16.4+). En *Perfil y ajustes → Avisos en el móvil* se activan o desactivan en ese móvil, se elige qué tipos llegan (vale para todos los móviles de la cuenta) y se envía uno de prueba.

| Cuándo | Avisos |
| --- | --- |
| Al momento | Gastos que un compañero apunta, cambia o borra y que te tocan; pagos, confirmaciones y cierre de cuentas; alguien se une a un viaje o un viaje compartido pasa a realizado |
| Cada mañana | Vuelos, trenes, autobuses y barcos del día siguiente; entradas al alojamiento; pasaporte a 60, 30 y 7 días de un viaje fuera de la UE; recuerdos |
| Cada mañana, recordatorios | Deudas a 1, 4, 10 y 30 días de acabar el viaje; pagos por confirmar a los 2 y 7 días; gastos de ayer sin apuntar durante el viaje. Solo en viajes con compañeros con cuenta y con las cuentas abiertas (`src/lib/reminders.js`) |

- **Gastos y pagos:** los crean los disparadores de la base de datos (migración `20261124000000_expense_activity.sql`) en la tabla `notifications`. Tras guardar, la app llama a `/api/push?action=flush`, que los envía; varios gastos del mismo viaje llegan juntos (`src/lib/notifyGroup.js`).
- **Los de cada mañana:** el cron de Vercel (8:00 UTC: 9:00 en invierno y 10:00 en verano en España) llama a `/api/push?action=daily`, que guarda en `notifications` los de `daily_notifications()` (migración `20261125000000_full_inbox.sql`) y los recordatorios, envía lo pendiente y borra lo que tenga más de 60 días.
- **Compañeros:** al unirse alguien o pasar un viaje a realizado, la app llama a `/api/push` (`join` y `done`), que guarda el aviso en `notifications` y lo envía; el mismo aviso, como mucho una vez al día.

**Bandeja** (campana, `/app/avisos`, `src/pages/Notifications.tsx`): enseña los últimos 60 avisos de `notifications` y marca los que no se han leído, también en el icono de la app instalada si el sistema lo admite. Se guardan todos, aunque no haya ningún móvil suscrito o se desactive ese tipo: las preferencias solo deciden qué llega al móvil (`claim_notifications()`). El service worker muestra los avisos con `public/push-sw.js`.

Variables en Vercel: `VITE_VAPID_PUBLIC_KEY` (Config), `VAPID_PRIVATE_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y `CRON_SECRET` (Secret). Las claves VAPID se generan con `npx web-push generate-vapid-keys`.

### Día a día: horarios y notas

Cada día enseña arriba sus horarios de transporte y alojamiento (`src/lib/arrival.ts`): salidas y llegadas de los trayectos, entradas y salidas de los alojamientos y, el día que se llega, a qué hora más o menos se está en el alojamiento: la llegada del vuelo o el tren más el tiempo de salir (≈40 min en avión, 10-15 en tren o autobús) y el trayecto hasta la ciudad (con avión, la distancia del aeropuerto a ~40 km/h). Los sitios de cada día se ordenan arrastrando desde el asa (`src/components/useDragOrder.tsx`, el mismo arrastre que la ruta): las horas se quedan en su sitio y se recolocan las actividades, y al poner una hora el sitio se coloca en su lugar (`orderDay`, `reorderDay` y `setDayTime` en `src/lib/days.ts`). El buscador de sitios combina Wikipedia y OpenStreetMap (Photon, cerca de la parada), que encuentra el nombre escrito sin tildes ni letras especiales («besiktas» → Beşiktaş) y conoce barrios, bares o miradores sin artículo. Entre los sitios se pueden añadir notas («descanso + cerveza»): son filas con hora y orden que no cuentan como sitios ni van a la ruta de Google Maps (columna `kind` de `sights`, migración `20261027000000_sight_notes.sql`).

### Día a día: tiempo entre sitios

Entre cada sitio del día y el siguiente se ve cuánto se tarda andando y la distancia («12 min andando · 950 m», que abre ese tramo en Google Maps); si son más de 30 min, también una estimación en metro, bus o taxi. Debajo, el total del día, y un aviso si las horas apuntadas no dan para el trayecto (`src/lib/hops.ts`). Al momento, y sin conexión, se estima con la distancia en línea recta × 1,3 a 4,5 km/h (con «≈»); con red se cambia por la ruta a pie real de OpenStreetMap (`routing.openstreetmap.de`, de FOSSGIS: gratis y sin clave; una petición por día, que se guarda). Las notas no cuentan, y un sitio escrito a mano (sin ubicación) no tiene tramo.

### Hoy

Durante un viaje (hoy entre la ida y la vuelta), «Hoy» (`/app/hoy`, `src/pages/Today.tsx`) sustituye a Pasaporte en la barra de abajo del móvil, va la primera en el menú del ordenador y el inicio enseña un aviso para abrirla. Enseña lo siguiente que toca (el primer sitio sin ver, o un vuelo o una entrada que aún no ha pasado) con «Cómo llegar» (Google Maps desde donde estás) y «Ya lo he visto»; el plan del día con los horarios de transporte y alojamiento metidos por hora y los trayectos entre sitios; dónde se duerme esa noche; lo de mañana, y atajos a gastos, fotos, día a día y documentos. Sin viaje en marcha, cuánto falta para el siguiente. Usa la fecha y la hora del móvil (`src/lib/today.ts`); para ver otro día, `?fecha=AAAA-MM-DD&hora=HH:MM`.

### Viajes compartidos: realizado

Solo quien crea el viaje lo marca como realizado o planificado (lo impide un disparador en la base de datos; los compañeros siguen editando todo lo demás). Al marcarlo como realizado, los compañeros con cuenta reciben un aviso y el viaje sale en su perfil: su bitácora, su pasaporte, su mapa y, si su perfil es público, en su página pública (con la ruta, los sitios y las fotos; nunca los gastos). Cada compañero puede quitarlo de su cuenta («Más → Quitar de mi cuenta», que es salir del viaje). Migración `20261029000000_shared_trip_status.sql`.

### Revive tu viaje

En la página de cada viaje con al menos dos paradas, «Revive el viaje» («Ver la ruta animada» si aún está planificado) abre una repetición a pantalla completa (`src/components/TripReplay.tsx`): la cámara recorre la ruta en el globo, en cada parada salen sus fotos, se ilumina el país y cae el sello de cada país nuevo, con el contador de kilómetros y, si el viaje tiene banda sonora, el reproductor de Spotify. Las fotos sin parada salen juntas antes de terminar. Es una línea de tiempo calculada (`src/lib/replay.ts`): cada fotograma sale del segundo en el que se está, así que se puede pausar y saltar con la barra. Con «reducir movimiento» en el dispositivo, la cámara se queda quieta. Sin red para el mapa base usa las siluetas de los países. `?revive=1` abre el viaje directamente en la repetición.

### Recuerdos

El día que se cumplen años de una llegada de un viaje realizado, el inicio enseña «Hace 3 años llegabas a Estambul» con su foto (`src/lib/memories.ts`) y llega un aviso por la mañana (`daily_notifications()`; nació en la migración `20261030000000_memories.sql`), como mucho uno al día. Los dos abren la repetición del viaje. No cuentan la ciudad de salida ni la vuelta a casa, y van primero las paradas con fotos y las más antiguas. El aviso es solo texto: las fotos son privadas y sus enlaces caducan. Para ver otro día en el inicio, `?fecha=AAAA-MM-DD`.

### Sello al llegar

Durante un viaje, «Hoy» ofrece activar el sello. Después, al abrir la app o volver a ella en un país del viaje que no sea el de casa, cae su sello a pantalla completa, con vibración en Android (`src/components/ArrivalStamp.tsx`). Una vez por viaje y país. El país se calcula en el móvil con las siluetas de `public/geo` y, en costas e islas que quedan fuera de ellas, con la parada del viaje más cercana (a menos de 100 km) (`src/lib/welcome.ts`): la ubicación no sale del dispositivo. Una PWA no puede leer la ubicación en segundo plano, así que el sello cae al abrir la app. Para probarlo: `/app/hoy?fecha=AAAA-MM-DD&sello=TR`.

### Lo básico del país

«Hoy» enseña, fuera del país de casa, los teléfonos de emergencia, enchufes y si hace falta adaptador, lado de conducción, prefijo y moneda (`src/lib/countryFacts.ts`, `CountryFactsCard.tsx`). Son datos orientativos escritos a mano para unos 70 destinos; sin ficha no se enseña nada. Con el país de casa en España y fuera de la UE, enlaza a las recomendaciones de Exteriores.

### Reservas desde un correo

En «Alojamiento y transporte», «Añadir desde un correo» lee el texto pegado o un archivo `.eml` y propone los vuelos y alojamientos para revisarlos antes de guardar (`src/lib/import/booking.ts`, `BookingImport.tsx`). Primero busca datos schema.org y después patrones en español e inglés. Todo pasa en el navegador. Reenviar los correos a una dirección de la app necesitaría un dominio y un servicio de correo entrante.

### Foto del ticket

Cada gasto admite una foto del ticket: se reduce como las demás fotos, va al bucket privado `trip-docs` y se guarda en `expenses.receipt_path` (migración `20261031000000_expense_receipts.sql`). Sin conexión queda en la cola de `outbox.ts`. Solo se adjunta: el importe no se lee de la foto.

### Gastos al estilo Tricount

La pestaña Gastos de cada viaje enseña arriba tu saldo («Te deben 45 €», «Debes 12 €», «Estás en paz»), lo gastado entre todos y tu parte, y tres pestañas: **Gastos** (cada uno con lo que mueve en tu saldo: `+456 €` si pagaste tú, `−43 €` si te toca), **Saldos** (quién debe a quién con el mínimo de pagos, «Marcar como pagado» y «Compartir cuentas») y **Resumen** (presupuesto, por día, por persona y categorías). Saldar guarda un movimiento `settlement` (pagó quien debía, le toca a quien recibe): cuenta en los saldos pero no en el total ni en el presupuesto (migración `20261028000000_settlements_lodging_location.sql`).

### Alojamiento con ubicación

Al escribir el nombre del alojamiento salen sugerencias de OpenStreetMap (Photon, solo hoteles, hostales, apartamentos, campings…, primero los cercanos a la parada). Al elegir una se guardan la dirección y las coordenadas (`lat`/`lon` de `lodgings`): la tarjeta enlaza al punto exacto en Google Maps, el calendario lleva la ubicación y la hora estimada de llegada se calcula con la distancia real del aeropuerto al alojamiento.

### Modo oscuro

Por defecto la app sigue el tema del dispositivo (y cambia con él); en *Perfil y ajustes → Apariencia* se puede fijar en claro u oscuro (se guarda en ese dispositivo). Los colores son variables CSS (`src/index.css`): el modo oscuro solo cambia sus valores en `:root[data-theme='dark']`, que ponen `index.html` (antes de pintar, sin destello blanco) y `src/lib/theme.ts`. Para texto sobre `bg-ink` usa `text-paper`, no `text-white`: en oscuro, `ink` es claro. Los mapas usan `MAP_COLORS` y, en oscuro, el estilo «Dark» de OpenFreeMap.

### Fotos

Antes de subirse, cada foto se convierte a JPEG de 1600 px como máximo, sin metadatos (ni la ubicación GPS), y baja de calidad lo justo para quedarse en unos 350 KB; su miniatura, en unos 60 KB (`src/lib/images.ts`).

### Sin conexión

- **Tus datos se guardan en el móvil** (`src/lib/queryClient.ts`): la caché de React Query se copia en IndexedDB, así que viajes, pasaporte, países y deseos salen al instante al abrir la app, también en modo avión. Se borra al cerrar sesión o al entrar con otra cuenta.
- **Los cambios hechos sin red se guardan en cola** (`src/lib/outbox.ts`): paradas, sitios, viajes nuevos, gastos, presupuesto, equipaje, alojamientos, trayectos, fotos, países marcados y deseos. Se ven al momento y se envían en orden al volver la conexión; la cabecera enseña «Sin conexión» o los cambios pendientes. Si el servidor rechaza alguno al enviarlo, la app lo avisa.
- Los registros nuevos llevan su id desde el navegador: editar una parada recién creada sin red funciona, y reenviar una alta que ya había llegado no la duplica.
- **Documentos en el móvil** (`src/lib/offlineDocs.ts`, `docsSync.ts`): desde 30 días antes de la salida hasta la vuelta, los archivos del viaje se copian en IndexedDB al abrir la app y se abren en un visor propio (`DocViewer.tsx`, con pdf.js: Chrome para Android no abre un PDF guardado). No se descargan con el ahorro de datos activado. Se borran al acabar el viaje y al cerrar sesión.
- Siguen necesitando internet: invitaciones, enlaces públicos, perfil, pasaportes, documentos de otros viajes, tickets ya subidos, amigos y borrar la cuenta.
- Sin red, el buscador de ciudades usa el catálogo corto (~7.300 ciudades) que la app guarda al entrar, y las fotos ya vistas salen de la caché del service worker.

Para probarla en local: `npm run build && npm run preview` (el service worker no se activa con `npm run dev`). Necesita HTTPS en producción, que Vercel ya da.

## Antes de publicar (legal y privacidad)

- **Supabase en la UE:** al crear el proyecto, elige la región *Frankfurt (eu-central-1)*. La política de privacidad lo da por hecho.
- **Datos del titular:** rellena `VITE_LEGAL_NAME` y `VITE_LEGAL_EMAIL` (y `VITE_LEGAL_NIF` y `VITE_LEGAL_ADDRESS` si es una actividad económica) en el entorno de producción. Mientras falten, las páginas legales muestran un aviso de plantilla.
- **Revisión:** `/privacidad`, `/aviso-legal` y `/terminos` son plantillas razonables para un servicio gratuito en España; conviene que las revise un profesional antes de un lanzamiento comercial.
- **Marca:** comprueba el nombre «ROAM» en la OEPM y la EUIPO antes de usarlo públicamente.
- **Nominatim:** pon `VITE_CONTACT_EMAIL`. Si la app crece, usa un geocodificador propio o de pago.
- **Licencias de terceros:** en [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) y en `/creditos`.

- **Errores:** se registran sin datos personales en la tabla `error_log` (migración `20261126000000_error_log.sql`, `src/lib/errorLog.ts`); se miran en el panel de Supabase y se borran a los 30 días.

## Scripts

- `npm run data`: vuelve a descargar las fuentes abiertas y regenera `supabase/seed.sql`, `public/geo/regions/*.json` y `public/data/*.json`.
- `npm run icons`: recalcula los iconos usados y descarga la fuente recortada a `src/assets/fonts` (se ejecuta en cada build).
- `npm run avatars`: genera los monigotes de `public/avatars`.
- `npm run test:db`: ejecuta la migración y el seed en un Postgres embebido (PGlite) y comprueba las políticas RLS entre usuarios.
- `npm run test:e2e`: recorridos completos en modo demo con Playwright (en Windows, con el Edge instalado; en la CI, con Chromium).

## Estructura

- `supabase/migrations/`: esquema, RLS, vistas de lugares visitados, búsqueda de aeropuertos cercanos y bucket de fotos.
- `src/lib/api/`: interfaz de datos con dos implementaciones, `supabase.ts` (real) y `demo.ts` (navegador).
- `api/`: funciones de Vercel; `vercel.json` define sus rutas y el cron.
- `src/lib/stats.ts` y `src/lib/badges.ts`: estadísticas, rangos, insignias y sellos.
- `src/components/WorldMap.tsx`: mapa mundial (2D/3D/calor, países, rutas, pines). `RegionMap.tsx` es el mapa por país.
- `src/pages/`: portada, acceso, Explorador & Mapa, Bitácora, Viaje, Editor, Pasaporte & Badges, Países, País, Bucket List y Ajustes.
