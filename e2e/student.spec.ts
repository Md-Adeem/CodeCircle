import {test,expect} from '@playwright/test';
test('student completes quiz, earns coins, redeems and downloads; password recovery revokes old session',async({page,request,browser})=>{
 const headers={'X-Fixture-Secret':process.env.E2E_FIXTURE_SECRET!};const fixture=await request.get('http://127.0.0.1:5000/__fixture/info',{headers});expect(fixture.ok()).toBeTruthy();const {quizId}=await fixture.json();
 await page.goto('/sign-in');await page.getByLabel('Email',{exact:true}).fill('browser@example.com');await page.getByLabel('Password',{exact:true}).fill('BrowserPassword123!');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/dashboard/);
 await page.goto(`/arena/${quizId}`);
 await page.getByRole('button',{name:/start/i}).click();
 const answer=page.getByRole('radio',{name:/B\. 4/});
 const savedAnswers=page.getByText(/1\/1 saved/);
 await answer.click();
 await expect(answer).toBeChecked();
 await expect(savedAnswers).toBeVisible();
 await page.reload();
 await expect(answer).toBeChecked();
 await expect(savedAnswers).toBeVisible();
 await page.getByRole('button',{name:'Finish quiz'}).click();await page.getByRole('button',{name:'Confirm submit'}).click();await expect(page.getByText('Results are locked until quiz close')).toBeVisible();expect((await request.post('http://127.0.0.1:5000/__fixture/close',{headers})).status()).toBe(204);await page.getByRole('button',{name:'Refresh result'}).click();await expect(page.getByText('Two plus two equals four.')).toBeVisible();
 await page.goto('/rewards');await expect(page.getByText('Pilot revision guide')).toBeVisible();await page.getByRole('button',{name:/redeem/i}).click();await page.getByRole('button',{name:'Confirm redemption'}).click();await expect(page.getByRole('link',{name:'In your library'})).toBeVisible();await page.goto('/library');await expect(page.getByText('Pilot revision guide')).toBeVisible();const download=page.waitForEvent('download');await page.getByRole('button',{name:'Download resource'}).click();expect((await download).suggestedFilename()).toBe('pilot.txt');
 const second=await browser.newPage();await second.goto('http://localhost:5173/forgot-password');await second.getByLabel('Email',{exact:true}).fill('browser@example.com');await second.getByRole('button',{name:'Send reset link'}).click();await second.getByRole('link',{name:/Open local reset link/}).click();await second.getByLabel('New password',{exact:true}).fill('UpdatedBrowserPassword123!');await second.getByLabel('Confirm password',{exact:true}).fill('UpdatedBrowserPassword123!');await second.getByRole('button',{name:'Reset password'}).click();await expect(second.getByText('Password reset. Sign in with your new password.')).toBeVisible();await page.goto('/dashboard');await expect(page).toHaveURL(/sign-in/);await second.close();
});
test('mobile public navigation and keyboard skip link',async({page})=>{await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:'Open menu'}).click();await expect(page.getByRole('navigation',{name:'Mobile navigation'})).toBeVisible();await page.getByRole('button',{name:'Close menu'}).click();await page.locator('a[href="#main-content"]').focus();await page.keyboard.press('Enter');await expect(page.locator('#main-content')).toBeFocused();});
