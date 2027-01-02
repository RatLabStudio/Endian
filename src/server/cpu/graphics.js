import { font } from "./font.js";
import getPixels from "get-pixels";

export class Graphics {
  constructor(cpu, resolutionX, resolutionY) {
    this.cpu = cpu;
    this.pixels = [];
    this.backgroundColor = "blue";
    this.fontColor = "white";
    this.resolutionX = resolutionX;
    this.resolutionY = resolutionY;

    this.textPos = {
      x: 0,
      y: 0,
    };

    this.caretHeight = 5;
    this.caretColor = this.fontColor;
    this.caretPos = null;
    this.caretTimer = null;
    this.caretBlinkRate = 500; // ms

    this.showingImage = false;

    this.lastUpdate = [];
    this.currentRow = 0;
    this.storedRow = 0;
    this.priorityRow = -1;

    this.nextRowData = null;

    // Will store objects: { char, x, y, width, height }
    this.charLog = [];

    this.clear();
    this.startCaretBlink();
  }

  // Scan starting from currentRow and wrap around so typing at the top
  // never starves changed rows near the bottom of the screen.
  checkForChangedRows() {
    if (this.lastUpdate.length !== this.pixels.length) return false;
    for (let offset = 0; offset < this.pixels.length; offset++) {
      let i = (this.currentRow + offset) % this.pixels.length;
      for (let j = 0; j < this.pixels[i].length; j++) {
        if (this.lastUpdate[i][j] !== this.pixels[i][j]) return i;
      }
    }
    return false;
  }

  nextRow() {
    this.currentRow++;
    if (this.currentRow >= this.resolutionY) this.currentRow = 0;
  }

  getNextRowData() {
    /*let changedRow = this.checkForChangedRows();
    this.storedRow = this.currentRow;
    if (changedRow !== false) this.currentRow = changedRow;*/

    let rowToSend = this.currentRow;
    let data = {
      row: rowToSend,
      pixels: this.pixels[rowToSend],
    };

    // Only update the snapshot for the row we actually sent
    if (this.lastUpdate.length !== this.pixels.length) {
      this.lastUpdate = this.pixels.map((arr) => arr.slice());
    } else {
      this.lastUpdate[rowToSend] = this.pixels[rowToSend].slice();
    }

    //if (changedRow == false)
    this.nextRow();
    //else this.currentRow = this.storedRow;
    this.nextRowData = data;
    //return data;
  }

  getRowData(row) {
    let rowToSend = row;
    if (this.priorityRow >= 0) rowToSend = this.priorityRow;
    this.priorityRow = -1;
    /*let changedRow = this.checkForChangedRows();
    if (changedRow !== false) rowToSend = changedRow;*/
    if (this.pixels[rowToSend]) return { row: rowToSend, data: this.pixels[rowToSend] };
    else return false;
  }

  clear() {
    this.pixels = [];
    for (let row = 0; row < this.resolutionY; row++) {
      this.pixels.push([]);
      for (let col = 0; col < this.resolutionX; col++) {
        this.pixels[row][col] = this.backgroundColor;
      }
    }
    this.caretPos = null;
    this.showingImage = false;
    this.currentRow = 0;
    this.textPos.x = 9;
    this.textPos.y = 7;
    this.charLog = [];
  }

  setPixel(x, y, active) {
    if (this.pixels && this.pixels[y] && this.pixels[y][x] !== undefined) {
      this.pixels[y][x] = active;
    }
  }

  requestRowPriority(row) {
    if (this.priorityRow < 0 || (this.priorityRow >= 0 && row < this.priorityRow)) this.priorityRow = row;
  }

  // Draws a 1px vertical caret at the current textPos
  drawCaret() {
    this.eraseCaret();
    this.caretPos = { x: this.textPos.x, y: this.textPos.y };
    for (let r = this.caretPos.y; r < this.caretPos.y + this.caretHeight; r++) {
      this.setPixel(this.caretPos.x, r, this.caretColor);
    }
  }

  // Erases the caret wherever it was last drawn
  eraseCaret() {
    if (!this.caretPos) return;
    for (let r = this.caretPos.y; r < this.caretPos.y + this.caretHeight; r++) {
      this.setPixel(this.caretPos.x, r, this.backgroundColor);
    }
    this.caretPos = null;
  }

  toggleCaret() {
    if (this.caretPos) {
      this.eraseCaret();
    } else {
      this.drawCaret();
    }
  }

  startCaretBlink(intervalMs = this.caretBlinkRate) {
    this.stopCaretBlink();
    this.caretBlinkRate = intervalMs;
    this.caretTimer = setInterval(() => {
      this.toggleCaret();
    }, this.caretBlinkRate);
  }

  stopCaretBlink() {
    if (this.caretTimer !== null) {
      clearInterval(this.caretTimer);
      this.caretTimer = null;
    }
  }

  simplifyChar(char) {
    if (char == " ") char = "space";
    else if (char == ":") char = "colon";
    else if (char == "!") char = "exclamation";
    else if (char == ".") char = "dot";
    else if (char == '"') char = "quote";
    return char;
  }

  unsimplifyChar(char) {
    if (char == "space") char = " ";
    else if (char == "color") char = ":";
    else if (char == "exclamation") char = "!";
    else if (char == "dot") char = ".";
    else if (char == "quote") char = '"';
    return char;
  }

  // Prints a character to the screen
  printCharacter(char) {
    char = this.simplifyChar(char);

    if (char == "backspace") {
      this.deleteCharacter();
      return;
    } else if (char == "enter") {
      this.enterLine();
      return;
    }

    let rawChar = char;
    let glyph = font[char.toLowerCase()];
    if (!glyph) return;

    // Clear the screen first if an image was being displayed
    if (this.showingImage || this.cpu.glitching) {
      this.cpu.glitching = false;
      this.clear();
      this.drawCaret();
      this.startCaretBlink();
    }

    this.eraseCaret();

    let charWidth = glyph[0].length;
    let charHeight = glyph.length;

    // Wrap BEFORE drawing if the character won't fit on the current line
    if (this.textPos.x + charWidth >= this.resolutionX - 12) {
      this.continueLine(false);
    }

    // Clear screen if full before drawing
    if (this.textPos.y + charHeight >= this.resolutionY) {
      this.clear();
    }

    let drawX = this.textPos.x;
    let drawY = this.textPos.y;

    for (let i = 0; i < charHeight; i++) {
      for (let j = 0; j < charWidth; j++) {
        if (glyph[i][j] === 1) {
          this.setPixel(j + drawX, i + drawY, this.fontColor);
        }
      }
    }

    this.requestRowPriority(drawY);

    this.charLog.push({
      char: rawChar,
      x: drawX,
      y: drawY,
      width: charWidth,
      height: charHeight,
    });

    this.textPos.x += charWidth + 1;
    this.drawCaret();
    this.startCaretBlink();
  }

  deleteCharacter() {
    if (this.charLog.length <= 0) return;

    this.eraseCaret();

    let last = this.charLog.pop();

    for (let r = last.y; r < last.y + last.height; r++) {
      for (let c = last.x; c < last.x + last.width; c++) {
        this.setPixel(c, r, this.backgroundColor);
      }
    }

    this.requestRowPriority(last.y);

    this.textPos.x = last.x;
    this.textPos.y = last.y;
    this.drawCaret();
    this.startCaretBlink();
  }

  // Prints a string of characters to the screen
  printString(str) {
    str = str.toLowerCase();
    for (let i = 0; i < str.length; i++) {
      this.printCharacter(str[i]);
    }
    this.nextLine();
  }

  // Moves the cursor to the start of the next line
  nextLine() {
    this.eraseCaret();
    this.textPos.x = 9;
    this.textPos.y += 7;
    this.charLog = [];
    this.drawCaret();
    this.startCaretBlink();
  }

  continueLine(shouldDrawCaret = true) {
    this.eraseCaret();
    this.textPos.x = 9;
    this.textPos.y += 7;
    if (shouldDrawCaret) {
      this.drawCaret();
    }
  }

  enterLine() {
    let cmd = "";
    for (let i = 0; i < this.charLog.length; i++) cmd += this.unsimplifyChar(this.charLog[i].char);
    this.nextLine();
    if (this.textPos.y > this.resolutionY / 2) this.clear();
    this.cpu.runCommand(cmd);
  }

  // Displays Image on Computer Screen
  displayImage(url) {
    this.stopCaretBlink();
    this.clear();

    const drawPixels = (data, width) => {
      let x = 0;
      let y = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (x >= width) {
          x = 0;
          y++;
        }
        this.setPixel(x, y, `rgba(${data[i]},${data[i + 1]},${data[i + 2]},${data[i + 3]})`);
        x++;
      }
      this.showingImage = true;
    };

    const handleError = () => {
      this.printString(`Image "${url.substring(url.lastIndexOf("/"))}" not found!`);
    };

    if (typeof window !== "undefined") {
      // Browser (singleplayer / GitHub Pages): use native Image + Canvas
      const img = new Image();
      img.crossOrigin = "anonymous";

      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, img.width, img.height);
        drawPixels(data, 128);
      };

      img.onerror = handleError;
      img.src = url;
    } else {
      // Node.js (multiplayer server): keep using get-pixels via dynamic import
      import("get-pixels")
        .then(({ default: getPixels }) => {
          getPixels(url, (err, pixels) => {
            if (err) {
              handleError();
              return;
            }
            drawPixels(pixels.data, 128);
          });
        })
        .catch(handleError);
    }
  }
}
