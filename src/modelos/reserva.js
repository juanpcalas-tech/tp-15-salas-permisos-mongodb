const mongoose = require("mongoose");
const reservasSchema = new mongoose.Schema(
  {
    propietario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Usuario",
      required: true,
      immutable: true,
    },  
    estudiante: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    sala: {
      type: String,
      required: true,
      enum: ["Sala Norte", "Sala Sur", "Sala Multimedia"],
    },
    fecha: { type: String, required: true, trim: true },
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
module.exports = { Reserva };
