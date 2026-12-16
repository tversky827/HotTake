import { Redirect } from 'expo-router';

/**
 * The Create tab never renders: its tab button opens the /compose modal.
 * This route exists only so the tab has a slot; a deep link here forwards to compose.
 */
export default function CreateTab() {
  return <Redirect href="/compose" />;
}
