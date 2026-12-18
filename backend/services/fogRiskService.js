function calculateFogRisk(weather) {
    const visibility = weather.visibility;
    const humidity = weather.humidity;
    const temperature = weather.temperature;
    const windSpeed = weather.windSpeed;

    let score = 0;

    // Visibility
    if (visibility < 0.2) {
        score += 50;
    } else if (visibility < 0.5) {
        score += 40;
    } else if (visibility < 1) {
        score += 30;
    } else if (visibility < 2) {
        score += 15;
    }

    // Humidity
    if (humidity >= 95) {
        score += 25;
    } else if (humidity >= 90) {
        score += 20;
    } else if (humidity >= 80) {
        score += 10;
    }

    // Temperature
    if (temperature <= 5) {
        score += 15;
    } else if (temperature <= 10) {
        score += 10;
    }

    // Low wind
    if (windSpeed < 5) {
        score += 10;
    }

    if (score >= 75) {
        return {
            level: "CRITICAL",
            score: score
        };
    }

    if (score >= 50) {
        return {
            level: "HIGH",
            score: score
        };
    }

    if (score >= 25) {
        return {
            level: "MODERATE",
            score: score
        };
    }

    return {
        level: "LOW",
        score: score
    };
}

module.exports = calculateFogRisk;