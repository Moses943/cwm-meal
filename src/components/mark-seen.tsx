'use client';
import { useEffect } from 'react';
import { markSeen } from '@/app/(app)/notifications/actions';
export default function MarkSeen() { useEffect(() => { void markSeen(); }, []); return null; }
