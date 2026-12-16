const { exigirSesion } = require("../middleware/autenticacion");
const express = require("express");
const {
  prepararAreaReservas,
  crearMiddlewarePropiedad,
  validarDatosReserva,
} = require("../middleware/reservas");

function crearRouterReservas(controladorReservas, servicioReservas) {
  const router = express.Router();
  const exigirPropiedad = crearMiddlewarePropiedad(servicioReservas);

  router.use(prepararAreaReservas);
  router.get("/", controladorReservas.listar);
  router.get("/nueva", exigirSesion, controladorReservas.mostrarFormulario);
  router.post(
    "/",
    exigirSesion,
    validarDatosReserva,
    controladorReservas.crear,
  );

  router.get(
    "/:id/autor",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.mostrarAutor,
  );
  router.get(
    "/:id/editar",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.mostrarEdicion,
  );
  router.post(
    "/:id/editar",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.guardarEdicion,
  );
  router.get(
    "/:id/disponibilidad",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.mostrarCambioParcial,
  );
  router.post(
    "/:id/disponibilidad",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.guardarCambioParcial,
  );
  router.get(
    "/:id/eliminar",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.mostrarEliminacion,
  );
  router.post(
    "/:id/eliminar",
    exigirSesion,
    exigirPropiedad,
    controladorReservas.eliminarWeb,
  );

  router.get("/:id", controladorReservas.mostrarDetalle);

  return router;
}

module.exports = { crearRouterReservas };

/*
const { exigirSesion } = require("../middleware/autenticacion");
const express = require("express");
const {
  prepararAreaReservas,
  validarDatosReserva,
} = require("../middleware/reservas");

function crearRouterReservas(controladorReservas) {
  const router = express.Router();
  router.get("/:id/autor", exigirSesion, controladorReservas.mostrarAutor);
  router.use(prepararAreaReservas);
  router.get("/", controladorReservas.listar);
  router.get("/nueva", exigirSesion, controladorReservas.mostrarFormulario);
  router.get("/:id/editar", exigirSesion, controladorReservas.mostrarEdicion);
  router.post("/:id/editar", exigirSesion, controladorReservas.guardarEdicion);
  router.get("/:id", controladorReservas.mostrarDetalle);

  router.post(
    "/",
    exigirSesion,
    validarDatosReserva,
    controladorReservas.crear,
  );
  router.get(
    "/:id/disponibilidad",
    exigirSesion,
    controladorReservas.mostrarCambioParcial,
  );
  router.post(
    "/:id/disponibilidad",
    exigirSesion,
    controladorReservas.guardarCambioParcial,
  );
  router.get(
    "/:id/eliminar",
    exigirSesion,
    controladorReservas.mostrarEliminacion,
  );
  router.post("/:id/eliminar", exigirSesion, controladorReservas.eliminarWeb);
  return router;
}
module.exports = { crearRouterReservas };
*/
