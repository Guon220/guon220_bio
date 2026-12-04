const LISTENBRAINZ_BASE = 'https://api.listenbrainz.org/1/';
const API_PREFIX = '/api/listenbrainz/';
const ALLOWED_USER = 'guon220';

function jsonResponse(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin'
    }
  });
}

function validateEndpoint(parts) {
  if (parts.length === 3 && parts[0] === 'user') {
    const [, username, endpoint] = parts;
    if (username !== ALLOWED_USER) return false;
    return ['playing-now', 'listens', 'listen-count'].includes(endpoint);
  }

  if (parts.length === 4 && parts[0] === 'stats' && parts[1] === 'user') {
    const [, , username, endpoint] = parts;
    if (username !== ALLOWED_USER) return false;
    return ['artists', 'recordings'].includes(endpoint);
  }

  return false;
}

export default {
  async fetch(request, env) {
    const requestUrl = new URL(request.url);

    if (!requestUrl.pathname.startsWith('/api/listenbrainz')) {
      return env.ASSETS.fetch(request);
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': requestUrl.origin,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Accept',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin'
        }
      });
    }

    if (request.method !== 'GET') {
      return jsonResponse({ error: 'Method not allowed' }, 405, requestUrl.origin);
    }

    if (!requestUrl.pathname.startsWith(API_PREFIX)) {
      return jsonResponse({ error: 'Unknown ListenBrainz API route' }, 404, requestUrl.origin);
    }

    let parts;
    try {
      parts = requestUrl.pathname.slice(API_PREFIX.length).split('/').filter(Boolean).map(decodeURIComponent);
    } catch (_) {
      return jsonResponse({ error: 'Invalid URL encoding' }, 400, requestUrl.origin);
    }

    if (!validateEndpoint(parts)) {
      return jsonResponse({ error: 'ListenBrainz endpoint is not allowed' }, 404, requestUrl.origin);
    }

    const query = new URLSearchParams();
    for (const [key, value] of requestUrl.searchParams.entries()) {
      if (key === 'count') {
        const count = Number(value);
        if (!Number.isInteger(count) || count < 1 || count > 5) {
          return jsonResponse({ error: 'Invalid count' }, 400, requestUrl.origin);
        }
        query.set('count', String(count));
      } else if (key === 'range' && value === 'all_time') {
        query.set('range', 'all_time');
      } else {
        return jsonResponse({ error: 'Unsupported query parameter' }, 400, requestUrl.origin);
      }
    }

    const encodedPath = parts.map(encodeURIComponent).join('/');
    const upstreamUrl = new URL(encodedPath, LISTENBRAINZ_BASE);
    upstreamUrl.search = query.toString();

    try {
      const upstream = await fetch(upstreamUrl.toString(), {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        redirect: 'follow'
      });

      const headers = new Headers();
      const contentType = upstream.headers.get('content-type');
      if (contentType) headers.set('Content-Type', contentType);
      headers.set('Cache-Control', 'no-store');
      headers.set('Access-Control-Allow-Origin', requestUrl.origin);
      headers.set('Vary', 'Origin');

      return new Response(upstream.status === 204 ? null : upstream.body, {
        status: upstream.status,
        headers
      });
    } catch (error) {
      return jsonResponse({ error: 'ListenBrainz upstream request failed', detail: String(error).slice(0, 180) }, 502, requestUrl.origin);
    }
  }
};
