import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';

const NAMES = {
  data: /^(Data|Daten)/,
  settings: /^(Settings|Einstellungen)/,
  review: /^(Review & start|Prüfen & starten)/,
};

/**
 * Opens a step of the training setup (Data, Settings, Review & start) with its button in the
 * stepper, once the steps before it allow it.
 */
export async function openSetupStep(step: keyof typeof NAMES): Promise<void> {
  const nav = await screen.findByRole('navigation', {
    name: /^(Steps of the setup|Schritte der Einrichtung)$/,
  });
  const button = within(nav).getByRole('button', { name: NAMES[step] });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
}
