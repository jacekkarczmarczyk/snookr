import { Channel, invoke } from '@tauri-apps/api/core';

/** A command as src-tauri/src/training.rs passes it on */
interface TrainingCommand {
    cmd: string;
    args?: unknown;
}

/** The training connected through the desktop app itself (SNKR-233), without the dev server: a TrainingLink of src/claude */
export function desktopTrainingLink() {
    return {
        async open(onCommand: (command: TrainingCommand) => Promise<unknown>): Promise<void> {
            const commands = new Channel<{ call: number; command: TrainingCommand }>();
            commands.onmessage = ({ call, command }) => void onCommand(command).then(answer => invoke('training_answer', { call, answer: JSON.stringify(answer) }));
            await invoke('training_connect', { commands });
        },
        close: (): Promise<void> => invoke('training_disconnect'),
    };
}
