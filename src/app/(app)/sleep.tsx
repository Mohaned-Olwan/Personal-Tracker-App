import React, { useState } from 'react';
import { SleepLog } from '@/components/SleepLog';
import { DateStepper, Screen } from '@/components/ui';
import { today } from '@/lib/date';

export default function SleepScreen() {
  const [date, setDate] = useState(today());
  return (
    <Screen>
      <DateStepper date={date} onChange={setDate} />
      <SleepLog date={date} />
    </Screen>
  );
}
