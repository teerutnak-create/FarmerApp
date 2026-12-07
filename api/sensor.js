import { createClient } from '@supabase/supabase-js';

function sendJson(res, status, body) {
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(204).end();

  if (req.method === 'GET') {
    const supabaseUrl = process.env.SUPABASE_URL || 'https://rymgsrvsziaijrnafvyx.supabase.co';
    const publicKey =
      process.env.SUPABASE_ANON_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      'sb_publishable_R1mQbFjN9ZTyFQ7zfhGLVA_QYt7UEuK';
    if (!supabaseUrl || !publicKey) {
      return sendJson(res, 503, { error: 'Sensor API is not configured' });
    }

    try {
      const supabase = createClient(supabaseUrl, publicKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      let query = supabase
        .from('sensor_readings')
        .select('device_id, plot_id, moisture, temperature, humidity, lux, rain, recorded_at')
        .order('recorded_at', { ascending: false })
        .limit(req.query?.history === '24h' ? 500 : 1);

      const plotId = typeof req.query?.plotId === 'string' ? req.query.plotId.trim() : '';
      if (plotId) query = query.eq('plot_id', plotId);
      if (req.query?.history === '24h') {
        query = query.gte('recorded_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
      }

      const { data, error } = await query;
      if (error) {
        console.error('Reading ESP32 sensor reading failed:', error);
        return sendJson(res, 500, { error: 'Could not read sensor reading' });
      }

      if (req.query?.history === '24h') {
        const history = (data || [])
          .map((reading) => ({
            moisture: Number(reading.moisture),
            recordedAt: reading.recorded_at,
            temperature: reading.temperature,
            humidity: reading.humidity,
            lux: reading.lux,
            rain: reading.rain,
          }))
          .filter((reading) => Number.isFinite(reading.moisture))
          .sort((a, b) => new Date(a.recordedAt) - new Date(b.recordedAt));
        return sendJson(res, 200, { history });
      }

      const reading = data?.[0];
      if (!reading) return sendJson(res, 404, { error: 'No sensor reading found' });

      return sendJson(res, 200, {
        moisture: Number(reading.moisture),
        humidity: Number(reading.moisture),
        deviceId: reading.device_id,
        plotId: reading.plot_id,
        temperature: reading.temperature,
        humidityActual: reading.humidity,
        lux: reading.lux,
        rain: reading.rain,
        recordedAt: reading.recorded_at,
      });
    } catch (error) {
      console.error('Sensor API failed:', error);
      return sendJson(res, 500, { error: 'Could not read sensor reading' });
    }
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.SUPABASE_URL || 'https://rymgsrvsziaijrnafvyx.supabase.co';
  const databaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    'sb_publishable_R1mQbFjN9ZTyFQ7zfhGLVA_QYt7UEuK';
  if (!supabaseUrl || !databaseKey) {
    return sendJson(res, 503, { error: 'Sensor API is not configured' });
  }

  const sensorToken = process.env.ESP32_SENSOR_TOKEN;
  if (sensorToken && req.headers.authorization !== `Bearer ${sensorToken}`) {
    return sendJson(res, 401, { error: 'Unauthorized sensor' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
  const plotId = typeof body.plotId === 'string' ? body.plotId.trim() : null;
  const moistureSource =
    body.moisture !== undefined && body.moisture !== null
      ? body.moisture
      : body.humidity;
  const moisture =
    moistureSource === undefined || moistureSource === null || String(moistureSource).trim() === ''
      ? NaN
      : Number(moistureSource);
  const inputTime = body.recordedAt || body.timestamp;
  const recordedAt = inputTime ? new Date(inputTime) : new Date();

  if (!deviceId || deviceId.length > 100) {
    return sendJson(res, 400, { error: 'deviceId is required and must be 100 characters or fewer' });
  }
  if (plotId && plotId.length > 150) {
    return sendJson(res, 400, { error: 'plotId must be 150 characters or fewer' });
  }
  if (!Number.isFinite(moisture) || moisture < 0 || moisture > 100) {
    return sendJson(res, 400, { error: 'moisture must be a number from 0 to 100 percent' });
  }
  if (Number.isNaN(recordedAt.getTime()) || recordedAt.getTime() > Date.now() + 5 * 60 * 1000) {
    return sendJson(res, 400, { error: 'recordedAt must be a valid time and cannot be in the future' });
  }

  try {
    const supabase = createClient(supabaseUrl, databaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const row = {
      device_id: deviceId,
      plot_id: plotId || null,
      moisture,
      recorded_at: recordedAt.toISOString(),
    };
    if (body.temperature !== undefined && Number.isFinite(Number(body.temperature))) {
      row.temperature = Number(body.temperature);
    }
    if (body.humidity !== undefined && Number.isFinite(Number(body.humidity))) {
      row.humidity = Number(body.humidity);
    }
    if (body.lux !== undefined && Number.isFinite(Number(body.lux))) {
      row.lux = Number(body.lux);
    }
    if (body.rain !== undefined) {
      row.rain =
        body.rain === true ||
        body.rain === 1 ||
        (typeof body.rain === 'string' && body.rain.toLowerCase() === 'true');
    }
    const { error } = await supabase.from('sensor_readings').insert(row);

    if (error) {
      console.error('Saving ESP32 sensor reading failed:', error);
      return sendJson(res, 500, { error: 'Could not save sensor reading' });
    }

    return sendJson(res, 201, { ok: true, recordedAt: recordedAt.toISOString() });
  } catch (error) {
    console.error('Sensor API failed:', error);
    return sendJson(res, 500, { error: 'Could not save sensor reading' });
  }
}
