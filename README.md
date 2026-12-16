# Trabajo Práctico 15 - Reservas de Salas con Permisos y Formularios Protegidos

Aplicación web (EJS) y API REST desarrolladas en Node.js (CommonJS) y Express para la gestión de reservas de salas, incorporando control de propiedad por usuario autenticado, privacidad de datos en consultas públicas, compatibilidad con registros heredados, protección CSRF, limitación de intentos de ingreso y cabeceras de seguridad.

---

## 1. Requisitos e Instalación

### Requisitos previos
- **Node.js** (v20.6+ recomendado para soporte nativo de `--env-file=.env` y `--watch`)
- Cuenta y clúster activo en **MongoDB Atlas**

### Pasos de instalación
1. Clonar el repositorio:
   ```bash
   git clone https://github.com
   cd tp-15-salas-permisos-mongodb
   ```
2. Instalar las dependencias del proyecto:
   ```bash
   npm install
   ```
3. Configurar las variables de entorno copiando el archivo de ejemplo y completando las credenciales reales de MongoDB Atlas y una clave aleatoria para sesiones:
   ```bash
   cp .env.example .env
   ```

---

## 2. Base de Datos y Variables de Entorno

### Base de datos utilizada
- **Motor:** MongoDB Atlas (tier gratuito / Atlas Free)
- **Nombre de la base:** `reservas_salas_u15`
- **Colecciones:** `reservas` y `usuarios` (más la colección `sessions` gestionada automáticamente por `connect-mongo`).

### Variables de entorno (`.env`)

| Variable | Descripción | Ejemplo ficticio (`.env.example`) |
| :--- | :--- | :--- |
| `PORT` | Puerto HTTP donde escucha el servidor | `3000` |
| `NODE_ENV` | Entorno de ejecución (`development` o `production`) | `development` |
| `MONGODB_URI` | Cadena de conexión SRV a MongoDB Atlas apuntando a `reservas_salas_u15` | `mongodb+srv://usuario_ejemplo:clave_ejemplo_1234@cluster-ejemplo.mongodb.net/reservas_salas_u15?retryWrites=true&w=majority&appName=ClusterEjemplo` |
| `SESSION_SECRET` | Clave secreta larga y aleatoria para firmar la cookie de sesión | `reemplazar_por_una_clave_secreta_larga_y_aleatoria_de_al_menos_32_caracteres` |

---

## 3. Ejecución Local y Scripts Disponibles

Para iniciar el servidor en modo desarrollo:
```bash
npm start
```
La aplicación quedará disponible en `http://localhost:3000`.

### Otros scripts útiles
- `npm run comprobardb`: Verifica la conexión con MongoDB Atlas.
- `npm run check`: Ejecuta verificación de formato (`prettier --check src`) y linter (`eslint src`).
- `npm run format`: Formatea automáticamente los archivos en `src/`.

---

## 4. Arquitectura de Seguridad, Privacidad y Regla de Propiedad

### Separación entre representación pública y consulta privada
- **Consultas públicas (`GET /reservas`, `GET /reservas/:id`, `GET /api/reservas`, `GET /api/reservas/consulta`, `GET /api/reservas/:id`):**
  - El servicio proyecta explicitamente `-email -propietario` en MongoDB y utiliza `representarReservaPublica`, devolviendo únicamente `id`, `estudiante`, `sala`, `fecha`, `turno`, `personas` y `estado`.
  - En la vista web de detalle (`views/reservas/detalle.ejs`), el controlador evalúa en servidor un booleano `esPropietario` para decidir si renderiza los enlaces de acción, sin exponer el identificador del propietario ni correos electrónicos en el HTML público.
- **Consultas privadas (`obtenerPrivadaPorId` y `obtenerAutor`):**
  - Exclusivas para la cuenta propietaria tras superar la verificación de sesión y propiedad (`GET /reservas/:id/editar`, `GET /reservas/:id/autor`, `GET /api/reservas/:id/autor`).

### Regla de propiedad, orden de middlewares y registros heredados
- **Orden de ejecución en rutas protegidas:** En todas las rutas con `:id` (Web y API), la cadena de middlewares ejecuta estrictamente:
  1. `protegerFormularios` (CSRF en métodos de escritura)
  2. `exigirSesion` (`401` en API / `303` a `/auth/login` en Web si no hay sesión)
  3. `exigirPropiedad` (`404` si el ID no existe; `403` si pertenece a otro usuario o es un registro heredado sin propietario)
  4. Validadores de entrada (`validarDatosReserva`, `validarReemplazoReserva`, `validarActualizacionReserva`) y controlador.
  De este modo, cualquier intento sobre un recurso ajeno se rechaza por permisos (`403`) **antes** de procesar o validar cambios.
- **Asignación e inmutabilidad:** Al crear (`POST`), `propietario` se asigna desde `req.session.usuario.id` y está marcado como `immutable: true` en el esquema Mongoose.
- **Compatibilidad con registros heredados y validación de fechas:**
  - En `src/modelos/reserva.js`, `propietario` es obligatorio solo en documentos nuevos (`required: function () { return this.isNew; }`). Los registros heredados sin `propietario` siguen siendo visibles en consultas públicas y rechazan cualquier modificación o borrado con `403` (`!documento.propietario || documento.propietario.toString() !== usuarioId`), sin apropiación automática.
  - Tanto el modelo como los validadores web y API exigen que `fecha` respete el formato estricto `AAAA-MM-DD` y exista en el calendario real (`esFechaCalendarioValida`).

### Lectura privada y uso de `populate`
- El endpoint privado `GET /api/reservas/:id/autor` y la vista `GET /reservas/:id/autor` ejecutan `obtenerAutor(id, usuarioId)`:
  ```js
  Reserva.findOne({ _id: id, propietario: usuarioId })
    .populate("propietario", "email")
    .lean();
  ```
- **Propósito de `populate`:** Resuelve la referencia `ObjectId` de `propietario` contra la colección `usuarios` proyectando únicamente el campo `email` (y `_id`). El campo `claveHash` del modelo `Usuario` posee `select: false` y nunca se expone. Si el documento de usuario ya no existiera, el método devuelve `null` y la interfaz informa la situación de forma controlada.

### Cookies, sesiones persistentes, CSRF y Rate Limiting
1. **Sesiones:** Almacenadas en MongoDB con `connect-mongo` y cookie `HttpOnly` + `SameSite`. Al iniciar sesión (`POST /auth/login` o `POST /api/auth/login`), `req.session.regenerate` renueva el ID de sesión y el token CSRF. Al salir (`POST /auth/salir` o `POST /api/auth/salir`), `req.session.destroy` elimina la sesión y limpia la cookie.
2. **CSRF:** `protegerFormularios` genera un token de 32 bytes hexadecimales (`crypto.randomBytes(32)`), lo compara con `crypto.timingSafeEqual` contra `req.body._csrf` (Web) o `X-CSRF-Token` (API), y elimina `req.body._csrf` tras validarlo.
3. **Rate Limit compartido:** `limitarIngreso` (`express-rate-limit`) limita a **5 intentos fallidos cada 15 minutos** (`skipSuccessfulRequests: true`) compartidos entre `POST /auth/login` y `POST /api/auth/login`, respondiendo `429 Too Many Requests` al sexto fallo. Este contador reside **en memoria del proceso Node.js** (no en MongoDB), por lo que aplica por IP/red y se reinicia si se reinicia el servidor.
4. **Helmet y revisión de dependencias:** Se configura `helmet` adaptando `upgrade-insecure-requests` y `strictTransportSecurity` según `NODE_ENV`. Se auditó el árbol de dependencias con `npm audit` y `npm outdated`, conservando versiones compatibles para CommonJS (`express` 5, `mongoose` 9, `helmet` 8, `express-rate-limit` 8) sin aplicar `npm audit fix --force`.

---

## 5. Secuencia de Pruebas y Matriz de Evidencias (Datos Ficticios)

Para verificar todas las reglas de privacidad, permisos e integridad de datos se emplearon dos cuentas ficticias y registros de prueba en `reservas_salas_u15`:
- **Cuenta A (ficticia):** `ana.torres@ejemplo.test` (ID usuario ficticio: `6760a1000000000000000001`)
  - Reserva propia A1 (ID ficticio): `6760b2000000000000000101` (`Sala Norte`, `2026-12-20`, `Mañana`, `3` personas, `pendiente`)
  - Reserva descartable A2 (ID ficticio): `6760b2000000000000000102` (`Sala Sur`, `2026-12-21`, `Tarde`, `2` personas, `pendiente`)
- **Cuenta B (ficticia):** `bruno.diaz@ejemplo.test` (ID usuario ficticio: `6760a1000000000000000002`)
  - Reserva propia B1 (ID ficticio): `6760b2000000000000000201` (`Sala Multimedia`, `2026-12-22`, `Noche`, `4` personas, `confirmada`)
- **Registro heredado sin propietario (ID ficticio):** `6760b2000000000000000999` (`Sala Norte`, `2026-11-10`, `Mañana`, `2` personas, `confirmada`, sin campo `propietario`)


| Caso de prueba | Interfaz / Petición | Cuenta utilizada | Estado esperado | Estado obtenido | Verificación posterior de integridad y resultado |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **1. Consulta pública y privacidad** | Web `GET /reservas` y API `GET /api/reservas/6760b2000000000000000101` | Anónimo (sin sesión) | `200 OK` | `200 OK` | Devuelve solo campos públicos (`id`, `estudiante`, `sala`, `fecha`, `turno`, `personas`, `estado`). No expone `email` ni `propietario` en JSON ni en HTML. |
| **2. Alta Web y Alta API con asignación de dueño** | Web `POST /reservas` y API `POST /api/reservas` (enviando incluso `propietario` falso en body) | Cuenta A (`ana.torres@ejemplo.test`) | `303` -> `200` (Web) / `201 Created` (API) | `303` -> `200` / `201 Created` | Se crea `6760b2000000000000000101` con `propietario` asignado desde sesión (`...0001`). Fecha inválida (`2026-02-30`) rechazada con `400`. |
| **3. Edición completa, parcial y baja propias** | API `PUT` y `PATCH` sobre `...0101`; `DELETE` sobre `...0102` (y equivalentes Web) | Cuenta A | `200` / `204` (API) y `303` (Web) | `200` / `204` y `303` | `GET /api/reservas/6760b2000000000000000101` posterior confirma nuevos valores y `propietario` intacto. `GET` sobre `...0102` devuelve `404`. |
| **4. Rechazo de mutaciones ajenas (API)** | API `PUT`, `PATCH` (`{"personas": 6}`) y `DELETE` sobre `6760b2000000000000000101` | Cuenta B (`bruno.diaz@ejemplo.test`) | `403 Forbidden` | `403 Forbidden` | Rechazado por `exigirPropiedad` antes de validar/procesar cambios. **Verificación posterior:** `GET /api/reservas/6760b2000000000000000101` confirma que la reserva sigue existiendo con sus datos originales intactos. |
| **5. Rechazo de vistas y formularios ajenos (Web)** | Web `GET` y `POST` en `/reservas/6760b2000000000000000101/editar`, `/disponibilidad` y `/eliminar` | Cuenta B | `403 Forbidden` | `403 Forbidden` | Renderiza vista de rechazo (`403`). **Verificación posterior:** `GET /reservas/6760b2000000000000000101` confirma que no hubo alteraciones ni borrado. |
| **6. Compatibilidad y protección de registro heredado** | `GET /api/reservas/6760b2000000000000000999` (público) y `PATCH` / `DELETE` con Cuenta A | Anónimo (`GET`) y Cuenta A (`PATCH`/`DELETE`) | `200 OK` (`GET`) / `403 Forbidden` (`PATCH`/`DELETE`) | `200 OK` / `403 Forbidden` | Visible en listados públicos sin errores de esquema. Rechaza escritura con `403`. **Verificación posterior:** `GET` posterior confirma que el registro heredado permanece intacto y sin dueño asignado. |
| **7. Consulta privada del autor (`populate`)** | Web `GET /reservas/6760b2000000000000000101/autor` y API `GET /api/reservas/6760b2000000000000000101/autor` | Cuenta A (propia) vs Cuenta B (ajena) | `200 OK` (Cuenta A) / `403 Forbidden` (Cuenta B) | `200 OK` / `403 Forbidden` | Cuenta A recibe `{ autor: { id: "...0001", email: "ana.torres@ejemplo.test" } }` sin `claveHash`. Cuenta B recibe `403`. |
| **8. Protección CSRF y rotación en login** | API `POST /api/reservas` sin `X-CSRF-Token` o reutilizando token previo a `POST /api/auth/login` | Cuenta A | `403 Forbidden` | `403 Forbidden` | Rechazado por `protegerFormularios`. **Verificación posterior:** `GET /api/reservas` confirma que no se creó ningún documento nuevo. |
| **9. Escritura anónima con token CSRF válido** | API `POST /api/reservas` enviando `X-CSRF-Token` obtenido de `GET /api/auth/csrf` sin autenticarse | Anónimo | `401 Unauthorized` | `401 Unauthorized` | Rechazado por `exigirSesion` (`"Iniciá sesión para modificar datos."`). **Verificación posterior:** `GET /api/reservas` confirma que no se insertaron datos. |
| **10. Límite de intentos de ingreso compartido** | 3 fallos en `POST /auth/login` + 2 fallos en `POST /api/auth/login` + 6to intento | IP local con `ana.torres@ejemplo.test` y clave errónea | `401` (intentos 1-5) / `429 Too Many Requests` (intento 6) | `401` (1-5) / `429` (6) | Contador compartido en memoria bloquea ambas rutas durante 15 minutos (`skipSuccessfulRequests: true`). |
| **11. Cabeceras Helmet y funcionamiento visual** | Navegador DevTools en `GET /reservas` y envío de formularios EJS | Anónimo y Cuenta A | `200 OK` con cabeceras de seguridad | `200 OK` | Presentes `X-Content-Type-Options`, `X-Frame-Options` y `Content-Security-Policy`; CSS y formularios operativos en `localhost`. |
