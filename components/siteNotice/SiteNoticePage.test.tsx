import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { json, mockApi, type MockResponse } from '@/test/mockApi';
import { renderWithStore } from '@/test/render';
import { NOTICE_FILE, NOTICE_NOW } from '@/test/siteNotice';

import SiteNoticePage from './SiteNoticePage';

const open = (file: () => MockResponse | Promise<MockResponse>) => {
  mockApi({ 'GET /notice.json': file });
  return renderWithStore(<SiteNoticePage />);
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOTICE_NOW);
});

describe('공지 화면 /notice (D-142 · v1.10, #510)', () => {
  it('제목(h1)·게시일·본문. 띠는 없다', async () => {
    open(() => json(200, NOTICE_FILE));
    expect(await screen.findByRole('heading', { level: 1, name: NOTICE_FILE.title })).toBeInTheDocument();
    expect(screen.getByText('2027년 1월 4일')).toHaveAttribute('datetime', '2027-01-04');
    expect(screen.queryByRole('complementary', { name: '공지' })).not.toBeInTheDocument();
  });

  it('본문은 글자 그대로 — HTML이나 링크로 바꾸지 않는다', async () => {
    open(() => json(200, NOTICE_FILE));
    const article = await screen.findByRole('article');
    expect(article).toHaveTextContent('<b>굵게</b> https://example.com');
    expect(article.querySelector('b, a')).toBeNull();
  });

  it('공지가 없으면 안내와 [첫 화면으로]', async () => {
    open(() => json(404));
    expect(await screen.findByRole('heading', { level: 1, name: '지금은 공지가 없어요' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '첫 화면으로' })).toHaveAttribute('href', '/');
  });

  it('읽지 못하면 [다시 시도], 확인하는 동안 카드가 남고 결과를 알린다', async () => {
    const answers: ((value: MockResponse) => void)[] = [];
    const { user } = open(() => new Promise((resolve) => answers.push(resolve)));
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0](json(500));
    expect(await screen.findByRole('heading', { level: 1, name: '공지를 불러오지 못했어요' })).toBeInTheDocument();
    expect(screen.getByText('잠시 후 다시 시도하세요.')).toBeInTheDocument();

    const retry = screen.getByRole('button', { name: '다시 시도' });
    await user.click(retry);
    expect(screen.getByRole('heading', { name: '공지를 불러오지 못했어요' })).toBeInTheDocument();
    expect(screen.queryByText('다시 확인했어요.')).not.toBeInTheDocument();
    answers[1](json(500));
    expect(await screen.findByText('다시 확인했어요.')).toBeInTheDocument();

    await user.click(retry);
    answers[2](json(200, NOTICE_FILE));
    expect(await screen.findByRole('heading', { name: NOTICE_FILE.title })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });
});
