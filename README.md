
# Trabajo Práctico 15 - Reservas de Salas con Permisos y Formularios Protegidos

Aplicación web (EJS) y API REST desarrolladas en Node.js (CommonJS) y Express para la gestión de reservas de salas, incorporando control de propiedad por usuario autenticado, protección CSRF, limitación de intentos de ingreso y cabeceras de seguridad.

## 1. Requisitos e Instalación

### Requisitos previos
- **Node.js** (v20.6+ recomendado para soporte nativo de `--env-file=.env` y `--watch`)
- Cuenta y clúster activo en **MongoDB Atlas**

### Pasos de instalación
1. Clonar el repositorio:
   git clone https://github.com
   cd tp-15-salas-permisos-mongodb

2. Instalar las dependencias del proyecto:
   npm install
3. Configurar las variables de entorno copiando el archivo de ejemplo:
   cp .env.example .env

---

## 2. Base de Datos y Variables de Entorno

### Base de datos utilizada
- **Motor:** MongoDB Atlas (tier gratuito / Atlas Free)
- **Nombre de la base:** `reservas_salas_u15`
- **Colecciones:** `reservas` y `usuarios` (más la colección de sesiones gestionada por `connect-mongo`).

### Variables de entorno (`.env`)

| Variable | Descripción | Ejemplo |
| :--- | :--- | :--- |
| `PORT` | Puerto HTTP donde escucha el servidor | `3000` |
| `NODE_ENV` | Entorno de ejecución (`development` o `production`) | `development` |
| `MONGODB_URI` | Cadena de conexión SRV a MongoDB Atlas apuntando a `reservas_salas_u15` | `mongodb+srv://usuario:clave@cluster0...` |
| `SESSION_SECRET` | Clave secreta larga y aleatoria para firmar la cookie de sesión | `clave_secreta_segura` |

---

## 3. Ejecución Local y Scripts Disponibles

Para iniciar el servidor en modo desarrollo:
```bash
npm start
```
La aplicación quedará disponible en `http://localhost:3000`.

### Otros scripts útiles
- `npm run comprobardb`: Verifica la conexión con MongoDB Atlas.
- `npm run check`: Ejecuta verificación de formato (`prettier`) y linter (`eslint`).

---

## 4. Arquitectura de Seguridad y Regla de Propiedad

### Regla de propiedad compartida (Web y API)
- **Asignación en el servidor:** El modelo `Reserva` posee el campo obligatorio e inmutable `propietario` (`ObjectId` con referencia a `Usuario`). Al crear una reserva (`POST /reservas` o `POST /api/reservas`), la identidad se toma exclusivamente de `req.session.usuario.id`, ignorando cualquier intento de envío desde el cliente.
- **Validación centralizada:** El servicio `reservas-mongo.js` implementa `comprobarPropiedad(id, usuarioId)` antes de cualquier lectura privada o escritura (`PUT`, `PATCH`, `DELETE` y sus equivalentes `POST` web).
  - Si no hay sesión activa: responde `401` en API o redirige `303` a `/auth/login` en Web.
  - Si el registro no existe: responde `404`.
  - Si el `propietario` no coincide con el usuario en sesión: responde `403`.
- **Inmutabilidad del dueño:** En reemplazos completos (`PUT` y edición web), el servicio reasigna `propietario: usuarioId`. En modificaciones parciales (`PATCH` y cambio de estado web), únicamente se admiten los campos `personas` y `estado`.
- **Reservas antiguas sin propietario:** Si existen registros previos sin el campo `propietario` en la base, siguen siendo visibles en las consultas públicas (`GET /reservas` y `GET /api/reservas`), pero nunca se asignan automáticamente a ningún usuario ni permiten edición/eliminación (`documento.propietario?.toString() !== usuarioId` devuelve `403`).

### Lectura privada y uso de `populate`
- Se implementó `obtenerAutor(id, usuarioId)` accesible mediante `GET /reservas/:id/autor` (vista EJS) y `GET /api/reservas/:id/autor` (JSON).
- Tras comprobar que el solicitante es el dueño de la reserva, se ejecuta:
  ```js
  Reserva.findOne({ _id: id, propietario: usuarioId })
    .populate("propietario", "email")
    .lean();
  ```
- **Propósito de `populate`:** Resuelve el `ObjectId` almacenado en `propietario` cruzándolo con la colección `usuarios`, proyectando **únicamente** el campo `email` (y `_id`). El campo `claveHash` del modelo `Usuario` tiene `select: false` por defecto y nunca se expone ni en los listados públicos ni en esta consulta privada. Si la cuenta relacionada ya no existiera, el método devuelve `null` y la vista informa la ausencia sin arrojar errores de plantilla.

### Secuencia de cookies, sesiones y protección CSRF
1. **Sesiones persistentes:** Las sesiones se almacenan en MongoDB mediante `connect-mongo` y se identifican en el navegador/cliente con una cookie `HttpOnly` y `SameSite`.
2. **Generación de token CSRF:** El middleware `protegerFormularios` genera un token aleatorio de 32 bytes hexadecimales (`crypto.randomBytes(32)`) asociado a `req.session.csrfToken` y lo expone en `res.locals.csrfToken` (para vistas EJS) y en el endpoint `GET /api/auth/csrf` (para clientes API).
3. **Validación y limpieza:** En toda petición de escritura (`POST`, `PUT`, `PATCH`, `DELETE`), incluidas registro, login y logout, se compara en tiempo constante (`crypto.timingSafeEqual`) el token recibido en `req.body._csrf` (Web) o en el header `X-CSRF-Token` (API). En formularios web, una vez validado, se elimina `req.body._csrf` (`delete req.body._csrf`) para no interferir con los validadores estrictos de campos permitidos.
4. **Renovación de ciclo de vida:**
   - Al iniciar sesión (`POST /auth/login` o `POST /api/auth/login`), se ejecuta `req.session.regenerate(...)`, invalidando el identificador de sesión y el token CSRF anónimo anterior. El cliente debe solicitar un nuevo token (`GET /api/auth/csrf` o recargando la vista) antes de operar autenticado.
   - Al cerrar sesión (`POST /auth/salir` o `POST /api/auth/salir`), se destruye la sesión en MongoDB (`req.session.destroy`) y se limpia la cookie en el cliente.

### Límite de intentos de ingreso y cabeceras HTTP
- **Rate Limiting compartido:** Ambos endpoints de inicio de sesión (`POST /auth/login` y `POST /api/auth/login`) comparten la misma instancia de `express-rate-limit` (`limitarIngreso`), configurada con una ventana de **15 minutos** y un máximo de **5 intentos fallidos** (`skipSuccessfulRequests: true`). A partir del sexto fallo responde `429 Too Many Requests`.
  - *Nota técnica:* Este contador se almacena **en memoria local del proceso Node.js** (no confundir con el almacenamiento persistente de sesiones en MongoDB). Dado que el bloqueo se indexa por dirección IP, múltiples usuarios detrás de una misma red o NAT pueden compartir el mismo límite, y el contador se reinicia si el servidor se reinicia.
- **Helmet:** Se configuró `helmet` ajustando `contentSecurityPolicy` (`upgrade-insecure-requests: null` en `development`) y `strictTransportSecurity` activo solo en producción, garantizando compatibilidad con estilos, scripts locales y formularios en `localhost`.
- **Auditoría de dependencias (`npm audit`):** Se revisaron las dependencias instaladas con `npm audit` manteniendo versiones compatibles de Express 5, Mongoose 9, Helmet 8 y `express-rate-limit` 8 sin aplicar actualizaciones forzadas (`--force`) que rompan la compatibilidad CommonJS.

---

## 5. Secuencia de Pruebas y Matriz de Evidencias

Para las pruebas de autorización se utilizaron dos cuentas ficticias registradas en `reservas_salas_u15`:
- **Cuenta A:** `usuario.a@ejemplo.test` (creadora de Reserva 1 y Reserva 2)
- **Cuenta B:** `usuario.b@ejemplo.test` (creadora de Reserva 3 y Reserva 4)

| Caso de prueba | Interfaz / Método | Cuenta utilizada | Estado esperado | Estado obtenido | Verificación de datos y resultado |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Consulta pública sin sesión** | Web `GET /reservas` y API `GET /api/reservas?sala=Sala+Norte&orden=personas-asc` | Anónimo (sin login) | `200 OK` | `200 OK` | Listado, búsqueda por texto, filtros, ordenamiento y paginación operativos sin exponer emails de propietarios ni hashes. |
| **Alta Web y Alta API** | Web `POST /reservas` y API `POST /api/reservas` | Cuenta A (`usuario.a@ejemplo.test`) | `303` -> `200` (Web) / `201 Created` (API) | `303` -> `200` / `201 Created` | El servidor asigna `propietario` automáticamente con el ID de la Cuenta A desde la sesión. |
| **Operaciones propias** | API `PUT`, `PATCH`, `DELETE` `/api/reservas/:id` y Web `POST` `/editar`, `/disponibilidad`, `/eliminar` | Cuenta A sobre reserva propia | `200` / `204` (API) y `303` (Web) | `200` / `204` y `303` | Cambios persistidos en MongoDB; `propietario` permanece intacto tras `PUT` y `PATCH`; reserva descartable eliminada. |
| **Operaciones ajenas** | API `PUT`, `PATCH`, `DELETE` y Web `POST` `/editar`, `/disponibilidad`, `/eliminar` | Cuenta B sobre reserva de Cuenta A | `403 Forbidden` | `403 Forbidden` | Todas las escrituras rechazadas con cuerpo válido e ID existente; documento en MongoDB sin alteraciones. |
| **Acceso directo a formularios ajenos** | Web `GET /reservas/:id/editar`, `/disponibilidad`, `/eliminar` | Cuenta B sobre reserva de Cuenta A | `403 Forbidden` | `403 Forbidden` | Renderiza vista de rechazo (`Acción no disponible`) aun accediendo por URL directa sin botón visible. |
| **Token CSRF ausente o previo al login** | API `POST /api/reservas` sin `X-CSRF-Token` o con token previo a `POST /api/auth/login` | Cuenta A | `403 Forbidden` | `403 Forbidden` | Rechazado con `"La verificación del formulario venció o no es válida"`. Sin creación en base de datos. |
| **Escritura anónima con token válido** | API `POST /api/reservas` con `X-CSRF-Token` obtenido de `GET /api/auth/csrf` sin login | Anónimo | `401 Unauthorized` | `401 Unauthorized` | Rechazado por `exigirSesion` (`"Iniciá sesión para modificar datos."`). |
Usa el código con precaución.
| Consulta privada del autor | Web GET /reservas/:id/autor y API GET /api/reservas/:id/autor | Cuenta A (propia) y Cuenta B (ajena) | 200 OK (propia) / 403 (ajena) | 200 OK / 403 Forbidden | Devuelve { autor: { id, email } } mediante populate solo al propietario; sin claveHash. |
| Límite de intentos fallidos (Rate Limit) | POST /auth/login (3 fallos) + POST /api/auth/login (2 fallos y 6to intento) | IP local con credenciales inválidas | 401 (intentos 1-5) y 429 (intento 6+) | 401 (1-5) y 429 Too Many Requests (6+) | Contador compartido bloquea ambas vías de login al 6to fallo durante 15 minutos. |
| Cabeceras de seguridad y recursos | Navegador DevTools / GET /reservas | Anónimo y autenticado | 200 OK con cabeceras Helmet | 200 OK | Presentes X-Content-Type-Options, X-Frame-Options, Content-Security-Policy; CSS y formularios funcionales. |