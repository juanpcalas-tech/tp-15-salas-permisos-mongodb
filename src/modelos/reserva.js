const mongoose = require("mongoose");

function esFechaCalendarioValida(valor) {
  if (typeof valor !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    return false;
  }
  const [anio, mes, dia] = valor.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === anio &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

const reservasSchema = new mongoose.Schema(
  {
    propietario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Usuario",
      required: function () {
        return this.isNew;
      },
      immutable: true,
    },
    estudiante: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    sala: {
      type: String,
      required: true,
      enum: ["Sala Norte", "Sala Sur", "Sala Multimedia"],
    },
    fecha: {
      type: String,
      required: true,
      trim: true,
      validate: {
        validator: esFechaCalendarioValida,
        message: "La fecha debe tener formato AAAA-MM-DD y ser válida.",
      },
    },
    turno: { type: String, required: true, enum: ["Mañana", "Tarde", "Noche"] },
    personas: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
      validate: { validator: Number.isInteger, message: "Debe ser Entero" },
    },
    estado: {
      type: String,
      default: "pendiente",
      enum: ["pendiente", "confirmada"],
    },
  },
  { collection: "reservas" },
);
const Reserva = mongoose.model("Reserva", reservasSchema);
module.exports = { Reserva, esFechaCalendarioValida };
