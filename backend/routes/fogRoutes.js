const FogReport = require("../models/FogReport");
const express = require("express");

const calculateFogRisk = require("../services/fogRiskService");

const router = express.Router();

router.get("/test", (req, res) => {
    res.json({
        message: "FogGuard API is working"
    });
});

router.post("/analyze", async (req, res) => {
    const {
        visibility,
        humidity,
        temperature,
        windSpeed
    } = req.body;

    if (
        visibility === undefined ||
        humidity === undefined ||
        temperature === undefined ||
        windSpeed === undefined
    ) {
        return res.status(400).json({
            error: "Weather information is required"
        });
    }

    try {
        const risk = calculateFogRisk({
            visibility,
            humidity,
            temperature,
            windSpeed
        });

        const report = await FogReport.create({
            visibility,
            humidity,
            temperature,
            windSpeed,
            riskLevel: risk.level,
            riskScore: risk.score
        });

        res.json({
            message: "Fog analysis completed",
            weather: {
                visibility,
                humidity,
                temperature,
                windSpeed
            },
            fogRisk: risk,
            reportId: report._id
        });

    } catch (error) {
        console.error(error);

        res.status(500).json({
            error: "Failed to save fog report"
        });
    }
});

module.exports = router;