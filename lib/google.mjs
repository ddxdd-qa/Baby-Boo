import { createHash, randomBytes } from 'node:crypto';

const account = 'dedy.blinda94@gmail.com';
const stateCookie = '__Host-baby_boo_google';
const cookieOptions = 'Path=/; Secure; HttpOnly; SameSite=Lax';
const random = () => randomBytes(32).toString('base64url');

export async function googleLogin(request, url, config, sessionCookie) {
  const callback = new URL('/api/records?action=google-callback', url.origin).href;
  const redirect = (location, cookies) => {
    const headers = new Headers({
      Location: location,
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    for (const cookie of cookies) headers.append('Set-Cookie', cookie);
    return new Response(null, { status: 303, headers });
  };

  if (url.searchParams.get('action') === 'google') {
    const state = random();
    const verifier = random();
    const params = new URLSearchParams({
      client_id: config.id,
      redirect_uri: callback,
      response_type: 'code',
      scope: 'openid email',
      state,
      login_hint: account,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    return redirect('https://accounts.google.com/o/oauth2/v2/auth?' + params,
      [`${stateCookie}=${state}.${verifier}; ${cookieOptions}; Max-Age=600`]);
  }

  const clear = `${stateCookie}=; ${cookieOptions}; Max-Age=0`;
  const failed = () => redirect('/?login=failed', [clear]);
  const saved = request.headers.get('cookie')?.split(';').map(item => item.trim())
    .find(item => item.startsWith(stateCookie + '='))?.slice(stateCookie.length + 1);
  const [state, verifier] = saved?.split('.') ?? [];
  const code = url.searchParams.get('code');
  if (!state || !verifier || state !== url.searchParams.get('state') || !code) return failed();

  try {
    const token = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      body: new URLSearchParams({
        code,
        code_verifier: verifier,
        client_id: config.id,
        client_secret: config.secret,
        redirect_uri: callback,
        grant_type: 'authorization_code',
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!token.ok) return failed();
    const { access_token: accessToken } = await token.json();
    if (typeof accessToken !== 'string' || !accessToken) return failed();
    const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return failed();
    const user = await response.json();
    if (user.email_verified !== true || user.email?.toLowerCase() !== account || !user.sub) {
      return redirect('/?login=denied', [clear]);
    }
    return redirect('/', [clear, sessionCookie]);
  } catch {
    return failed();
  }
}
