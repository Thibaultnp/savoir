import {
  clearGoogleAccessToken,
  getCachedGoogleAccessToken,
  requestGoogleMeetAccessToken,
} from './firebase';

export interface CreatedMeetSpace {
  name: string;
  meetingUri: string;
  meetingCode: string;
}

export function isValidGoogleMeetUrl(raw: string | undefined): boolean {
  if (!raw) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && parsed.hostname === 'meet.google.com';
  } catch {
    return false;
  }
}

export async function createGoogleMeetSpace(retried = false): Promise<CreatedMeetSpace> {
  const accessToken = getCachedGoogleAccessToken() || (await requestGoogleMeetAccessToken());

  const res = await fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({}),
  });

  if (res.status === 401 && !retried) {
    clearGoogleAccessToken();
    await requestGoogleMeetAccessToken();
    return createGoogleMeetSpace(true);
  }

  if (!res.ok) {
    const errPayload = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    const msg = errPayload.error?.message || '';
    if (res.status === 403) {
      throw new Error(
        'Accès Google Meet refusé. Autorisez la création de réunions Google Meet lors de la connexion Google.'
      );
    }
    throw new Error(msg || `Impossible de créer la salle Google Meet (${res.status}).`);
  }

  const data = (await res.json()) as {
    name?: string;
    meetingUri?: string;
    meetingCode?: string;
  };

  if (!data.meetingUri || !isValidGoogleMeetUrl(data.meetingUri)) {
    throw new Error('Lien Google Meet invalide renvoyé par le service.');
  }

  return {
    name: data.name || '',
    meetingUri: data.meetingUri,
    meetingCode: data.meetingCode || '',
  };
}
