import { HelpMenu, NetworkSwitcher, useEditorStatus } from '../src/components/flow';

/**
 * The parts of the header that work with the editor: the network's name (the switcher) and the
 * help menu with the guide. Tests of the editor render it next to BuilderPage.
 */
export function EditorHeader() {
  const editor = useEditorStatus();
  return (
    <>
      <NetworkSwitcher />
      <HelpMenu editor={editor} visitor={false} pricing={false} legal={[]} preferences={false} />
    </>
  );
}
