import { test } from '@playwright/test';
import { assertBuildIdentity } from '../shared/build-identity';

test('tested artifact matches the final build identity and static hashes', async ({ request }) => {
  await assertBuildIdentity(request);
});
