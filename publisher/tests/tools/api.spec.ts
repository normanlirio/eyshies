import { test, expect } from '../../src/fixtures/base.fixture';
import { TestData } from '../../src/data/testData';
import { Logger } from '../../src/utils/logger';

test.describe('API Tests', () => {
  test('should fetch users successfully', async ({ apiHelper }) => {
    Logger.info('Testing GET users API');

    const response = await apiHelper.get(TestData.apiEndpoints.users);

    expect(response.status).toBe(200);
    expect(response.body).toBeDefined();
    expect(Array.isArray(response.body)).toBe(true);

    Logger.info('GET users API test passed');
  });

  test('should create a new user successfully', async ({ apiHelper }) => {
    Logger.info('Testing POST create user API');

    const newUser = {
      name: 'Test User',
      email: 'testuser@example.com',
      role: 'user',
    };

    const response = await apiHelper.post(TestData.apiEndpoints.users, newUser);

    expect(response.status).toBe(201);
    expect(response.body).toBeDefined();
    expect(response.body.email).toBe(newUser.email);

    Logger.info('POST create user API test passed');
  });

  test('should update user successfully', async ({ apiHelper }) => {
    Logger.info('Testing PUT update user API');

    const updateData = {
      name: 'Updated User Name',
      email: 'updated@example.com',
    };

    const response = await apiHelper.put(`${TestData.apiEndpoints.users}/1`, updateData);

    expect(response.status).toBe(200);
    expect(response.body).toBeDefined();
    expect(response.body.name).toBe(updateData.name);

    Logger.info('PUT update user API test passed');
  });

  test('should partially update user successfully', async ({ apiHelper }) => {
    Logger.info('Testing PATCH user API');

    const patchData = {
      name: 'Patched Name',
    };

    const response = await apiHelper.patch(`${TestData.apiEndpoints.users}/1`, patchData);

    expect(response.status).toBe(200);
    expect(response.body).toBeDefined();

    Logger.info('PATCH user API test passed');
  });

  test('should delete user successfully', async ({ apiHelper }) => {
    Logger.info('Testing DELETE user API');

    const response = await apiHelper.delete(`${TestData.apiEndpoints.users}/1`);

    expect(response.status).toBe(204);

    Logger.info('DELETE user API test passed');
  });

  test('should handle API errors correctly', async ({ apiHelper }) => {
    Logger.info('Testing API error handling');

    const response = await apiHelper.get('/api/nonexistent-endpoint');

    expect(response.status).toBe(404);

    Logger.info('API error handling test passed');
  });
});
