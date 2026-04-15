let emergencyMode = false;
let useCurrentLocation = false;
let userLocation = null;
let googleMapsApiKey = '';
let mapInstance = null;
let directionsService = null;
let directionsRenderer = null;
let currentRoute = {
  distanceText: '--',
  etaText: '--',
  etaMinutes: null
};

const defaultLocation = { lat: 12.9716, lng: 77.5946 };

const appShell = document.getElementById('appShell');
const originInput = document.getElementById('origin');
const destinationInput = document.getElementById('destination');
const useLocationBtn = document.getElementById('useLocationBtn');
const trafficInput = document.getElementById('traffic');
const trafficBadge = document.getElementById('trafficBadge');
const speedInput = document.getElementById('speed');
const emergencyToggle = document.getElementById('emergencyToggle');
const emergencyStatus = document.getElementById('emergencyStatus');
const getDecisionBtn = document.getElementById('getDecisionBtn');
const errorMessage = document.getElementById('errorMessage');
const loadingRow = document.getElementById('loadingRow');
const resultCard = document.getElementById('resultCard');
const decisionText = document.getElementById('decisionText');
const messageText = document.getElementById('messageText');
const distanceText = document.getElementById('distanceText');
const etaText = document.getElementById('etaText');
const decisionBadge = document.getElementById('decisionBadge');
const mapNote = document.getElementById('mapNote');

function setTrafficBadge(level) {
  const normalized = ['Low', 'Medium', 'High'].includes(level) ? level : 'Low';
  trafficBadge.textContent = normalized;
  trafficBadge.className = `status-pill traffic-${normalized.toLowerCase()}`;
}

function setEmergencyMode(active) {
  emergencyMode = active;
  document.body.classList.toggle('emergency-active', active);
  emergencyToggle.classList.toggle('active', active);
  emergencyToggle.setAttribute('aria-pressed', String(active));
  emergencyStatus.textContent = active
    ? 'Emergency Mode Active – Priority routing enabled'
    : 'Emergency Mode Inactive';

  if (mapInstance) {
    mapInstance.setZoom(active ? 15 : 13);
  }
}

function setLoading(isLoading) {
  loadingRow.classList.toggle('hidden', !isLoading);
  getDecisionBtn.disabled = isLoading;
  useLocationBtn.disabled = isLoading;
  getDecisionBtn.textContent = isLoading ? 'Calculating...' : 'Get Decision';
}

function animateResultCard() {
  resultCard.classList.remove('animate-in');
  void resultCard.offsetWidth;
  resultCard.classList.add('animate-in');
}

function setResult(decision, message, routeDetails) {
  const normalizedDecision = String(decision || '').toUpperCase();
  decisionText.textContent = normalizedDecision || 'No decision';
  messageText.textContent = message || '';
  distanceText.textContent = routeDetails?.distanceText || '--';
  etaText.textContent = routeDetails?.etaText || '--';
  decisionBadge.textContent = normalizedDecision || 'Result';

  resultCard.className = 'result-card';

  if (normalizedDecision.includes('EMERGENCY')) {
    resultCard.classList.add('emergency');
    decisionBadge.style.background = 'rgba(239, 68, 68, 0.18)';
    decisionBadge.style.color = '#fecaca';
  } else if (normalizedDecision === 'REROUTE') {
    resultCard.classList.add('reroute');
    decisionBadge.style.background = 'rgba(239, 68, 68, 0.18)';
    decisionBadge.style.color = '#fecaca';
  } else if (normalizedDecision === 'WAIT') {
    resultCard.classList.add('wait');
    decisionBadge.style.background = 'rgba(250, 204, 21, 0.18)';
    decisionBadge.style.color = '#fde68a';
  } else if (normalizedDecision === 'GO') {
    resultCard.classList.add('go');
    decisionBadge.style.background = 'rgba(34, 197, 94, 0.18)';
    decisionBadge.style.color = '#bbf7d0';
  }

  animateResultCard();
}

function showError(message) {
  errorMessage.textContent = message;
}

function clearError() {
  errorMessage.textContent = '';
}

function setMapNote(message) {
  if (mapNote) {
    mapNote.textContent = message;
  }
}

function validateInputs() {
  const destination = destinationInput.value.trim();
  const traffic = trafficInput.value;
  const speed = Number(speedInput.value);

  if (!originInput.value.trim() && !useCurrentLocation) {
    return 'Please enter a starting point or use current location.';
  }

  if (!destination) {
    return 'Please enter a destination.';
  }

  if (!['Low', 'Medium', 'High'].includes(traffic)) {
    return 'Please choose a valid traffic level.';
  }

  if (!Number.isFinite(speed) || speed < 0 || speed > 300) {
    return 'Please enter a speed between 0 and 300 km/h.';
  }

  return null;
}

function parseDurationTextToMinutes(durationText) {
  if (!durationText || typeof durationText !== 'string') {
    return null;
  }

  const text = durationText.toLowerCase();
  let minutes = 0;

  const dayMatch = text.match(/(\d+)\s*day/);
  const hourMatch = text.match(/(\d+)\s*hour/);
  const minuteMatch = text.match(/(\d+)\s*min/);

  if (dayMatch) {
    minutes += Number(dayMatch[1]) * 24 * 60;
  }

  if (hourMatch) {
    minutes += Number(hourMatch[1]) * 60;
  }

  if (minuteMatch) {
    minutes += Number(minuteMatch[1]);
  }

  return minutes || null;
}

function normalizePlaceQuery(value) {
  const trimmed = String(value || '').trim();
  if (!trimmed) {
    return '';
  }

  if (trimmed === 'Current location' || trimmed.includes(',')) {
    return trimmed;
  }

  return `${trimmed}, Bengaluru, Karnataka, India`;
}

async function fetchConfig() {
  const response = await fetch('/config');
  if (!response.ok) {
    throw new Error('Failed to load configuration');
  }
  const config = await response.json();
  googleMapsApiKey = config.googleMapsApiKey || '';
  return config;
}

function loadGoogleMapsScript(apiKey) {
  return new Promise((resolve, reject) => {
    if (!apiKey) {
      reject(new Error('Google Maps API key is missing'));
      return;
    }

    if (window.google && window.google.maps) {
      resolve();
      return;
    }

    const existingScript = document.getElementById('googleMapsScript');
    if (existingScript) {
      existingScript.addEventListener('load', resolve, { once: true });
      existingScript.addEventListener('error', () => reject(new Error('Google Maps failed to load')), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.id = 'googleMapsScript';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&callback=initMap`;
    script.onerror = () => reject(new Error('Google Maps failed to load'));
    document.head.appendChild(script);
    window.__resolveGoogleMaps = resolve;
  });
}

function resolveOrigin() {
  if (useCurrentLocation && userLocation) {
    return userLocation;
  }

  return originInput.value.trim();
}

function updateMapNoteForRoute(origin, destination, routeDetails) {
  const routeLabel = typeof origin === 'string' ? origin : 'Current location';
  setMapNote(`${routeLabel} to ${destination}. Distance: ${routeDetails.distanceText} • ETA: ${routeDetails.etaText}`);
}

function calculateRoute(origin, destination) {
  if (!directionsService || !directionsRenderer) {
    return Promise.reject(new Error('Map is not ready yet'));
  }

  const originQuery = typeof origin === 'string' ? normalizePlaceQuery(origin) : origin;
  const destinationQuery = typeof destination === 'string' ? normalizePlaceQuery(destination) : destination;

  return new Promise((resolve, reject) => {
    directionsService.route(
      {
        origin: originQuery,
        destination: destinationQuery,
        travelMode: google.maps.TravelMode.DRIVING,
        drivingOptions: {
          departureTime: new Date(),
          trafficModel: google.maps.TrafficModel.BEST_GUESS
        }
      },
      (response, status) => {
        if (status !== 'OK' || !response) {
          const statusMessage = {
            NOT_FOUND: 'One of the addresses could not be found.',
            ZERO_RESULTS: 'No driving route was found for this trip.',
            REQUEST_DENIED: 'Directions API is not enabled or this key is restricted.',
            OVER_QUERY_LIMIT: 'Google Maps query limit reached. Try again shortly.',
            INVALID_REQUEST: 'The route request was incomplete.'
          }[status] || 'Unable to calculate route. Please check the addresses and try again.';

          reject(new Error(statusMessage));
          return;
        }

        directionsRenderer.setDirections(response);

        const leg = response.routes[0].legs[0];
        const distanceText = leg.distance?.text || '--';
        const etaText = leg.duration?.text || '--';
        const etaMinutes = parseDurationTextToMinutes(etaText);

        currentRoute = { distanceText, etaText, etaMinutes };
        resolve(currentRoute);
      }
    );
  });
}

window.initMap = function initMap() {
  const mapElement = document.getElementById('map');
  if (!mapElement || !window.google || !window.google.maps) {
    setMapNote('Map unavailable.');
    if (window.__resolveGoogleMaps) {
      window.__resolveGoogleMaps();
      delete window.__resolveGoogleMaps;
    }
    return;
  }

  mapInstance = new google.maps.Map(mapElement, {
    center: defaultLocation,
    zoom: 13,
    disableDefaultUI: true,
    zoomControl: true,
    mapTypeControl: false,
    streetViewControl: false,
    fullscreenControl: false,
    styles: [
      { elementType: 'geometry', stylers: [{ color: '#0f172a' }] },
      { elementType: 'labels.text.fill', stylers: [{ color: '#94a3b8' }] },
      { elementType: 'labels.text.stroke', stylers: [{ color: '#0f172a' }] },
      { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#1e293b' }] },
      { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0b4f6c' }] }
    ]
  });

  directionsService = new google.maps.DirectionsService();
  directionsRenderer = new google.maps.DirectionsRenderer({
    map: mapInstance,
    suppressMarkers: false,
    preserveViewport: false,
    polylineOptions: {
      strokeColor: '#38bdf8',
      strokeOpacity: 0.95,
      strokeWeight: 6
    }
  });

  new google.maps.Marker({
    position: defaultLocation,
    map: mapInstance,
    title: 'Bangalore',
    animation: google.maps.Animation.DROP
  });

  setMapNote('Showing Bangalore default location.');

  if (window.__resolveGoogleMaps) {
    window.__resolveGoogleMaps();
    delete window.__resolveGoogleMaps;
  }
};

async function initializeMap() {
  try {
    const config = await fetchConfig();
    if (config.googleMapsApiKey) {
      await loadGoogleMapsScript(config.googleMapsApiKey);
      if (window.google && window.google.maps && !mapInstance) {
        window.initMap();
      }
    } else {
      setMapNote('Google Maps API key not configured.');
    }
  } catch (error) {
    setMapNote('Map could not be loaded.');
  }
}

async function handleDecisionRequest() {
  clearError();
  const validationError = validateInputs();
  if (validationError) {
    showError(validationError);
    return;
  }

  setLoading(true);
  try {
    const origin = resolveOrigin();
    const destination = destinationInput.value.trim();
    const routeDetails = await calculateRoute(origin, destination);

    if (emergencyMode && mapInstance) {
      mapInstance.setZoom(16);
    }

    updateMapNoteForRoute(origin, destination, routeDetails);

    const response = await fetch('/predict', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        origin: typeof origin === 'string' ? origin : 'Current location',
        destination,
        traffic: trafficInput.value,
        speed: Number(speedInput.value),
        emergency: emergencyMode,
        distance: routeDetails.distanceText,
        etaText: routeDetails.etaText,
        etaMinutes: routeDetails.etaMinutes
      })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Unable to get decision');
    }

    setResult(data.decision, data.message, {
      distanceText: data.distance || routeDetails.distanceText,
      etaText: data.etaText || routeDetails.etaText
    });
  } catch (error) {
    showError(error.message || 'Failed to calculate decision.');
  } finally {
    setLoading(false);
  }
}

function useCurrentLocationHandler() {
  clearError();

  if (!navigator.geolocation) {
    showError('Geolocation is not supported by this browser.');
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (position) => {
      userLocation = {
        lat: position.coords.latitude,
        lng: position.coords.longitude
      };
      useCurrentLocation = true;
      originInput.value = 'Current location';
      originInput.placeholder = 'Using current location';

      if (mapInstance) {
        mapInstance.setCenter(userLocation);
        mapInstance.setZoom(14);
      }

      setMapNote('Current location selected as origin.');
    },
    () => {
      showError('Unable to access your location. Please type a starting point manually.');
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

function handleTrafficChange() {
  setTrafficBadge(trafficInput.value);
  clearError();
}

emergencyToggle.addEventListener('click', () => {
  setEmergencyMode(!emergencyMode);
});

getDecisionBtn.addEventListener('click', handleDecisionRequest);
useLocationBtn.addEventListener('click', useCurrentLocationHandler);

speedInput.addEventListener('input', clearError);
originInput.addEventListener('input', () => {
  useCurrentLocation = false;
  clearError();
});
destinationInput.addEventListener('input', clearError);
trafficInput.addEventListener('change', handleTrafficChange);

setTrafficBadge(trafficInput.value);
setEmergencyMode(false);
setResult('Awaiting input', 'Enter trip details and request a recommendation.');
initializeMap();
