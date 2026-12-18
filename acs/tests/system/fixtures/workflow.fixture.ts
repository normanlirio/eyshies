import { test as base } from '@/system/fixtures/types';
import PageManager from '@/system/utils/PageManager';

export const test = base.extend<{ _scholar1Lifecycle: void }>({
  _scholar1Lifecycle: [
    async ({ pageManager }: { pageManager: PageManager }, use: () => Promise<void>, testInfo: any) => {
      pageManager.scholar1.setVideoDir(testInfo.outputDir);

      await use();

      const failed = testInfo.status !== testInfo.expectedStatus;

      if (failed) {
        const s1Page = pageManager.scholar1.getPage();
        if (s1Page) {
          const screenshot = await s1Page.screenshot({ fullPage: true }).catch(() => null);
          if (screenshot) {
            await testInfo.attach('scholar1-failure', { body: screenshot, contentType: 'image/png' });
          }
        }
      }

      const videoPath = await pageManager.scholar1.closeAndGetVideoPath();
      if (videoPath) {
        await testInfo.attach('scholar1-video', { path: videoPath, contentType: 'video/webm' });
      }
    },
    { auto: true },
  ],
});
