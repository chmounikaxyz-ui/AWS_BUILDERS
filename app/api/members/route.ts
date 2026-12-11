import { NextResponse } from 'next/server'

export async function PATCH() {
  return NextResponse.json(
    { error: 'Account roles are fixed at registration and cannot be changed afterward.' },
    { status: 403 },
  )
}
