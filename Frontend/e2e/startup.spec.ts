import { expect, test } from '@playwright/test';

const healthBody = {
  data: {
    status: 'ok',
    service: 'hostelhub-api',
    apiVersion: 'v1',
    timestamp: '2026-01-01T00:00:00.000Z',
  },
  meta: { requestId: 'req-e2e-12345' },
};

test.describe('web app startup', () => {
  test('renders the shell and shows the API as reachable (API response is mocked)', async ({
    page,
  }) => {
    await page.route('**/api/v1/health', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', json: healthBody }),
    );

    await page.goto('/');

    await expect(page.getByRole('heading', { level: 1, name: 'HostelHub' })).toBeVisible();
    await expect(page.getByText('No hostel-management features are available yet')).toBeVisible();
    await expect(page.getByTestId('api-status')).toHaveText('API reachable');
  });

  test('shows the API as unavailable when the request fails', async ({ page }) => {
    await page.route('**/api/v1/health', (route) => route.abort());

    await page.goto('/');

    await expect(page.getByTestId('api-status')).toContainText('API unavailable');
  });

  test('shows a not-found page for unknown routes', async ({ page }) => {
    await page.route('**/api/v1/health', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', json: healthBody }),
    );

    await page.goto('/does-not-exist');

    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});
