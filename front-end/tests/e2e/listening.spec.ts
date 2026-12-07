import { ADMIN, expect, IDS, STUDENT, test } from './fixtures';

const DRAFT = `/listening/${IDS.clipDraft}`;

test('LI-S01: Khách và học viên mở clip nháp nhận 404, không lộ tiêu đề hay lời thoại', async ({ page, loginAs }) => {
    for (const who of ['khách', 'học viên']) {
        if (who === 'học viên') await loginAs(STUDENT);
        const response = await page.goto(DRAFT);
        await expect(page.getByText('Không tìm thấy trang'), who).toBeVisible();
        await expect(page.getByText('E2E Clip Nháp'), who).toHaveCount(0);
        await expect(page.getByText('Secret draft line'), who).toHaveCount(0);
        expect(response?.status(), who).toBe(404);
    }
});

test('LI-E01: id clip sai định dạng hoặc không tồn tại trả 404', async ({ page }) => {
    for (const id of ['abc', crypto.randomUUID()]) {
        const response = await page.goto(`/listening/${id}`);
        expect(response?.status(), id).toBe(404);
    }
});

test('LI-H01: Admin mở clip nháp để xem thử', async ({ page, loginAs }) => {
    await loginAs(ADMIN);
    const response = await page.goto(DRAFT);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: 'E2E Clip Nháp' })).toBeVisible();
    await expect(page.getByText('Secret draft line').first()).toBeAttached();
});
