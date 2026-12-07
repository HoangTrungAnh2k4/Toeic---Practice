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

test('LI-H02: Lọc clip theo thể loại qua tab, thể loại sai trong URL quay về Tất cả', async ({ page }) => {
    const tabs = page.getByRole('navigation', { name: 'Lọc theo thể loại' });
    const clip = page.getByRole('link', { name: 'E2E Clip Hoạt hình' });

    await page.goto(`/listening?category=${encodeURIComponent('Hoạt hình')}`);
    await expect(tabs.getByRole('link', { name: /Hoạt hình/ })).toHaveAttribute('aria-current', 'true');
    await expect(clip).toBeVisible();
    // Thể loại chưa có clip không hiện tab
    await expect(tabs.getByRole('link', { name: /Tin tức/ })).toHaveCount(0);

    await page.goto(`/listening?category=${encodeURIComponent('Tin tức & sự kiện')}`);
    await expect(tabs.getByRole('link', { name: /Tin tức/ })).toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Thể loại này chưa có clip nào.')).toBeVisible();
    await expect(clip).toHaveCount(0);

    await page.goto('/listening?category=xyz');
    await expect(tabs.getByRole('link', { name: /Tất cả/ })).toHaveAttribute('aria-current', 'true');
    await expect(clip).toBeVisible();
});

test('LI-H03: Admin thêm/xóa thể loại, chặn trùng hoa-thường và chặn xóa thể loại đang có clip', async ({ page, loginAs, db }) => {
    // ASCII: không phụ thuộc lower() của collation DB với chữ có dấu
    const name = `E2E Category ${Date.now()}`;
    try {
        await loginAs(ADMIN);
        await page.goto('/exam-management/clips');
        const section = page.getByRole('region', { name: 'Thể loại' });
        const input = section.getByRole('textbox', { name: 'Tên thể loại mới' });
        const add = section.getByRole('button', { name: 'Thêm' });
        const confirm = page.getByRole('alertdialog').getByRole('button', { name: 'Xóa thể loại' });

        await input.fill(name);
        await add.click();
        await expect(section.getByRole('listitem').filter({ hasText: name })).toBeVisible();
        await expect(input).toHaveValue('');

        await input.fill(name.toUpperCase());
        await add.click();
        await expect(section.getByRole('alert')).toContainText('đã có');

        // Seed có clip thuộc "Phim": FK chặn xóa
        await section.getByRole('button', { name: 'Xóa thể loại Phim' }).click();
        await confirm.click();
        await expect(section.getByRole('alert')).toContainText('Còn clip thuộc thể loại này');
        await expect(section.getByRole('listitem').filter({ hasText: 'Phim' })).toBeVisible();

        await section.getByRole('button', { name: `Xóa thể loại ${name}` }).click();
        await confirm.click();
        await expect(section.getByRole('listitem').filter({ hasText: name })).toHaveCount(0);
        await expect(section.getByRole('alert')).toHaveCount(0);
    } finally {
        await db.from('clip_categories').delete().ilike('name', name);
    }
});
