const mongoose = require("mongoose");

const fogReportSchema = new mongoose.Schema({
    visibility: Number,
    humidity: Number,
    temperature: Number,
    windSpeed: Number,
    riskLevel: String,
    riskScore: Number,
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("FogReport", fogReportSchema);