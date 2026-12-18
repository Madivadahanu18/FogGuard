const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
require("dotenv").config();

const fogRoutes = require("./routes/fogRoutes");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/fog", fogRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "FogGuard Backend is running"
    });
});

mongoose.connect(process.env.MONGODB_URI)
    .then(() => {
        console.log("MongoDB connected");
    })
    .catch((error) => {
        console.error("MongoDB connection failed:", error);
    });

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`FogGuard backend running on port ${PORT}`);
});