import React from 'react';
import { KbdHint as PrimitiveKbdHint } from './primitives';

interface KbdHintProps {
  value: string;
  className?: string;
}

export const KbdHint: React.FC<KbdHintProps> = ({ value, className = '' }) => {
  return <PrimitiveKbdHint keys={[value]} className={className} />;
};