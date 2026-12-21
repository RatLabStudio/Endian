let cpu = null;

export let cmdList = {
  unknown: {
    function: () => {
      cpu.gpu.printString("Unknown command.");
      cpu.gpu.printString('Type "help" for commands.');
    },
  },
  help: {
    function: () => {
      cpu.gpu.printString("Command List:");
    },
  },
};

export function initialize(processor) {
  cpu = processor;
}
