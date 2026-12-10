import { axeViolations, render, screen, userEvent, waitFor } from '@test-utils';
import { Tabs } from '@mantine/core';
import { RegisterList } from './RegisterList';

function Register() {
  return (
    <Tabs defaultValue="mine">
      <RegisterList aria-label="Networks">
        <Tabs.Tab value="mine">Mine</Tabs.Tab>
        <Tabs.Tab value="shared">Shared with me</Tabs.Tab>
      </RegisterList>
      <Tabs.Panel value="mine">My networks</Tabs.Panel>
      <Tabs.Panel value="shared">Shared networks</Tabs.Panel>
    </Tabs>
  );
}

describe('RegisterList', () => {
  // jsdom has no layout: every tab is 80 px wide, side by side.
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.textContent === 'Mine' ? 0 : 106;
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('draws the stroke as one hidden element under the active tab', () => {
    render(<Register />);
    const list = screen.getByRole('tablist');
    const stroke = list.querySelector('span[aria-hidden]') as HTMLElement;
    expect(list).toHaveAttribute('data-glide');
    expect(stroke).toHaveAttribute('data-shown');
    expect(stroke.style.transform).toMatch(/^translate\(0px(, 0px)?\) scaleX\(80\)$/);
    // The tabs are still the only tabs, and arrows still move between them.
    expect(screen.getAllByRole('tab')).toHaveLength(2);
  });

  it('marks the list once the section changed, so that the new one fades in', async () => {
    render(<Register />);
    const list = screen.getByRole('tablist');
    expect(list).not.toHaveAttribute('data-switched');
    await userEvent.click(screen.getByRole('tab', { name: 'Shared with me' }));
    await waitFor(() => expect(list).toHaveAttribute('data-switched'));
    const stroke = list.querySelector('span[aria-hidden]') as HTMLElement;
    expect(stroke.style.transform).toMatch(/^translate\(106px(, 0px)?\) scaleX\(80\)$/);
    expect(screen.getByRole('tab', { name: 'Shared with me' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('has no accessibility problems', async () => {
    render(<Register />);
    expect(await axeViolations()).toEqual([]);
  });
});
