const express = require('express');
const path = require('path');
require('dotenv').config();

const app = express();
const port = process.env.PORT || 8080;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function normalizeTraffic(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === 'low') return 'Low';
  if (normalized === 'medium') return 'Medium';
  if (normalized === 'high') return 'High';
  return null;
}

function parseSpeed(value) {
  const speed = Number(value);
  if (!Number.isFinite(speed) || speed < 0 || speed > 300) return null;
  return speed;
}

function parseEmergency(value) {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function getDecision({ traffic, emergency, etaMinutes }) {
  if (emergency) {
    return {
      decision: 'EMERGENCY ROUTE',
      message: '🚑 Priority route activated for fastest travel'
    };
  }

  if (Number.isFinite(etaMinutes) && etaMinutes > 30) {
    return {
      decision: 'REROUTE',
      message: 'Long travel time detected. Suggested alternative route.'
    };
  }

  if (traffic === 'Medium') {
    return {
      decision: 'WAIT',
      message: 'Moderate traffic detected. Waiting briefly may improve travel time.'
    };
  }

  return {
    decision: 'GO',
    message: 'Traffic is light. Travel is clear.'
  };
}

app.get('/config', (req, res) => {
  res.json({
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || ''
  });
});

app.post('/predict', (req, res) => {
  const origin = typeof req.body.origin === 'string' ? req.body.origin.trim() : '';
  const destination = typeof req.body.destination === 'string' ? req.body.destination.trim() : '';
  const traffic = normalizeTraffic(req.body.traffic);
  const etaMinutes = parseSpeed(req.body.etaMinutes);
  const emergency = parseEmergency(req.body.emergency);
  const distance = typeof req.body.distance === 'string' ? req.body.distance.trim() : '';
  const etaText = typeof req.body.etaText === 'string' ? req.body.etaText.trim() : '';

  if (!origin) {
    return res.status(400).json({ error: 'Invalid origin' });
  }

  if (!destination) {
    return res.status(400).json({ error: 'Invalid destination' });
  }

  if (!traffic) {
    return res.status(400).json({ error: 'Invalid traffic level' });
  }

  if (!Number.isFinite(etaMinutes)) {
    return res.status(400).json({ error: 'Invalid ETA value' });
  }

  const result = getDecision({ traffic, emergency, etaMinutes });
  return res.json({
    ...result,
    route: `${origin} to ${destination}`
    ,distance,
    etaText,
    etaMinutes
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`Decision AI running on port ${port}`);
});
