import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Dialog } from './Dialog';

describe('Dialog initial focus', () => {
  it('opens on its heading instead of automatically highlighting the close button', () => {
    render(
      <Dialog label="屏蔽词规则" onClose={vi.fn()}>
        <div><h3>屏蔽词规则</h3><button>关闭</button></div>
      </Dialog>,
    );
    expect(screen.getByRole('heading', { name: '屏蔽词规则' })).toHaveFocus();
    expect(screen.getByRole('button', { name: '关闭' })).not.toHaveFocus();
  });

  it('preserves an input that explicitly requests typing focus', () => {
    render(
      <Dialog label="新建文件夹" onClose={vi.fn()}>
        <div><h3>新建文件夹</h3><input autoFocus aria-label="文件夹名称" /></div>
      </Dialog>,
    );
    expect(screen.getByRole('textbox', { name: '文件夹名称' })).toHaveFocus();
  });

  it('focuses the dialog when a media preview has no visible heading', () => {
    render(
      <Dialog label="前置镜子" onClose={vi.fn()}>
        <div><video /><button>关闭</button></div>
      </Dialog>,
    );
    expect(screen.getByRole('dialog', { name: '前置镜子' })).toHaveFocus();
  });

  it('restores the opener after the dialog unmounts', async () => {
    render(<button>打开规则</button>);
    const opener = screen.getByRole('button', { name: '打开规则' });
    opener.focus();
    const dialog = render(
      <Dialog label="屏蔽词规则" onClose={vi.fn()}>
        <div><h3>屏蔽词规则</h3><button>关闭</button></div>
      </Dialog>,
    );
    dialog.unmount();
    await waitFor(() => expect(opener).toHaveFocus());
  });
});
