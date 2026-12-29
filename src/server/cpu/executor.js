export class Executor {
  constructor(processor) {
    this.cpu = processor;
  }

  execute(cmd) {
    if (cmdList[cmd]) cmdList[cmd].function(this.cpu);
    else cmdList.unknown.function(this.cpu);
  }
}

export let cmdList = {
  unknown: {
    function: (cpu) => {
      cpu.gpu.printString("Unknown command.");
      cpu.gpu.printString('Type "help" for commands.');
    },
  },
  help: {
    function: (cpu) => {
      cpu.gpu.printString("Command List:");
      cpu.gpu.printString(" splash");
      cpu.gpu.printString(" crash");
    },
  },
  splash: {
    function: (cpu) => {
      cpu.gpu.displayImage("https://raw.githubusercontent.com/RatLabStudio/Frontend/refs/heads/main/assets/media/ratlab80.png");
    },
  },
  crash: {
    function: (cpu) => {
      cpu.glitching = true;
    },
  },
};
