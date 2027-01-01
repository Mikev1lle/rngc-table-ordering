export function smsConfigured(): boolean {
  return Boolean(process.env.AFRICASTALKING_API_KEY && process.env.AFRICASTALKING_USERNAME)
}

export async function sendAfricaTalkingSms(phone: string, message: string): Promise<boolean> {
  const apiKey = process.env.AFRICASTALKING_API_KEY
  const username = process.env.AFRICASTALKING_USERNAME
  if (!apiKey || !username) return false
  const form = new URLSearchParams({ username, to: `+${phone}`, message })
  const response = await fetch('https://api.africastalking.com/version1/messaging', {
    method: 'POST',
    headers: { apiKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
  if (!response.ok) return false
  const result = await response.json().catch(() => null) as {
    SMSMessageData?: { Recipients?: { status?: string }[] }
  } | null
  return !!result?.SMSMessageData?.Recipients?.some((recipient) =>
    ['success', 'sent', 'queued'].includes((recipient.status || '').toLowerCase())
  )
}
