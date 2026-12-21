import { NetworkObject } from "../simulation/objects/NetworkObject.js";
import { Graphics } from "./graphics.js";

import * as Commands from "./commands.js";

export class CPU {
  constructor(id) {
    this.id = id;
    this.gpu = new Graphics(this, 128, 96);
    this.object = new NetworkObject(this.id, "computer");

    this.textLines = [""]; // This array stores the raw string values of each row

    this.glitching = false;
    this.lastTick = 0;
    this.awaiting = null;

    Commands.initialize(this);
  }

  update() {
    // Glitching Animation
    if (this.glitching && new Date().getTime() > this.lastTick + 100) {
      let color = `rgb(${Math.floor(Math.random() * 255)},${Math.floor(Math.random() * 255)},${Math.floor(Math.random() * 255)})`;
      let yCord = Math.floor(Math.random() * this.gpu.resolutionY);
      for (let i = 0; i < this.gpu.resolutionX; i++) {
        for (let j = yCord; j < yCord + 10 || j < this.gpu.resolutionY; j++) {
          this.gpu.setPixel(i, j, color);
        }
      }
      this.lastTick = new Date().getTime();
    }
  }

  getData() {
    let nextRowData = this.gpu.getNextRowData();
    return {
      id: this.id,
      pixels: nextRowData.pixels,
      rowToUpdate: nextRowData.row,
      resolution: { x: this.gpu.resolutionX, y: this.gpu.resolutionY },
    };
  }

  typeChar(char) {
    let currentLine = this.textLines.length - 1;
    if (char == "backspace") this.textLines[currentLine] = this.textLines[currentLine].substring(0, this.textLines[currentLine].length - 1);
    else this.textLines[this.textLines.length - 1] += `${char}`;
    //console.log(this.textLines[currentLine]);
    this.gpu.printCharacter(char);
  }

  // Displays an error message if the CPU encounters an error, to prevent the simulation from crashing
  displayError(error) {
    this.gpu.backgroundColor = "rgba(200, 0, 0)";
    this.gpu.clear();
    this.gpu.printString("Error:");
    this.gpu.printString(error + "");
  }

  runCommand(cmd) {
    if (!Commands.cmdList[cmd]) Commands.cmdList.unknown.function();
    else Commands.cmdList[cmd].function();
  }
}
