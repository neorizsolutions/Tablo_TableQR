// @ts-nocheck
var qrcodegen;
((qrcodegen2) => {
  const _QrCode = class _QrCode {
    /*-- Constructor (low level) and fields --*/
    // Creates a new QR Code with the given version number,
    // error correction level, data codeword bytes, and mask number.
    // This is a low-level API that most users should not use directly.
    // A mid-level API is the encodeSegments() function.
    constructor(version, errorCorrectionLevel, dataCodewords, msk) {
      this.version = version;
      this.errorCorrectionLevel = errorCorrectionLevel;
      // The modules of this QR Code (false = light, true = dark).
      // Immutable after constructor finishes. Accessed through getModule().
      this.modules = [];
      // Indicates function modules that are not subjected to masking. Discarded when constructor finishes.
      this.isFunction = [];
      if (version < _QrCode.MIN_VERSION || version > _QrCode.MAX_VERSION)
        throw new RangeError("Version value out of range");
      if (msk < -1 || msk > 7)
        throw new RangeError("Mask value out of range");
      this.size = version * 4 + 17;
      let row = [];
      for (let i = 0; i < this.size; i++)
        row.push(false);
      for (let i = 0; i < this.size; i++) {
        this.modules.push(row.slice());
        this.isFunction.push(row.slice());
      }
      this.drawFunctionPatterns();
      const allCodewords = this.addEccAndInterleave(dataCodewords);
      this.drawCodewords(allCodewords);
      if (msk == -1) {
        let minPenalty = 1e9;
        for (let i = 0; i < 8; i++) {
          this.applyMask(i);
          this.drawFormatBits(i);
          const penalty = this.getPenaltyScore();
          if (penalty < minPenalty) {
            msk = i;
            minPenalty = penalty;
          }
          this.applyMask(i);
        }
      }
      assert(0 <= msk && msk <= 7);
      this.mask = msk;
      this.applyMask(msk);
      this.drawFormatBits(msk);
      this.isFunction = [];
    }
    /*-- Static factory functions (high level) --*/
    // Returns a QR Code representing the given Unicode text string at the given error correction level.
    // As a conservative upper bound, this function is guaranteed to succeed for strings that have 738 or fewer
    // Unicode code points (not UTF-16 code units) if the low error correction level is used. The smallest possible
    // QR Code version is automatically chosen for the output. The ECC level of the result may be higher than the
    // ecl argument if it can be done without increasing the version.
    static encodeText(text, ecl) {
      const segs = qrcodegen2.QrSegment.makeSegments(text);
      return _QrCode.encodeSegments(segs, ecl);
    }
    // Returns a QR Code representing the given binary data at the given error correction level.
    // This function always encodes using the binary segment mode, not any text mode. The maximum number of
    // bytes allowed is 2953. The smallest possible QR Code version is automatically chosen for the output.
    // The ECC level of the result may be higher than the ecl argument if it can be done without increasing the version.
    static encodeBinary(data, ecl) {
      const seg = qrcodegen2.QrSegment.makeBytes(data);
      return _QrCode.encodeSegments([seg], ecl);
    }
    /*-- Static factory functions (mid level) --*/
    // Returns a QR Code representing the given segments with the given encoding parameters.
    // The smallest possible QR Code version within the given range is automatically
    // chosen for the output. Iff boostEcl is true, then the ECC level of the result
    // may be higher than the ecl argument if it can be done without increasing the
    // version. The mask number is either between 0 to 7 (inclusive) to force that
    // mask, or -1 to automatically choose an appropriate mask (which may be slow).
    // This function allows the user to create a custom sequence of segments that switches
    // between modes (such as alphanumeric and byte) to encode text in less space.
    // This is a mid-level API; the high-level API is encodeText() and encodeBinary().
    static encodeSegments(segs, ecl, minVersion = 1, maxVersion = 40, mask = -1, boostEcl = true) {
      if (!(_QrCode.MIN_VERSION <= minVersion && minVersion <= maxVersion && maxVersion <= _QrCode.MAX_VERSION) || mask < -1 || mask > 7)
        throw new RangeError("Invalid value");
      let version;
      let dataUsedBits;
      for (version = minVersion; ; version++) {
        const dataCapacityBits2 = _QrCode.getNumDataCodewords(version, ecl) * 8;
        const usedBits = QrSegment.getTotalBits(segs, version);
        if (usedBits <= dataCapacityBits2) {
          dataUsedBits = usedBits;
          break;
        }
        if (version >= maxVersion)
          throw new RangeError("Data too long");
      }
      for (const newEcl of [_QrCode.Ecc.MEDIUM, _QrCode.Ecc.QUARTILE, _QrCode.Ecc.HIGH]) {
        if (boostEcl && dataUsedBits <= _QrCode.getNumDataCodewords(version, newEcl) * 8)
          ecl = newEcl;
      }
      let bb = [];
      for (const seg of segs) {
        appendBits(seg.mode.modeBits, 4, bb);
        appendBits(seg.numChars, seg.mode.numCharCountBits(version), bb);
        for (const b of seg.getData())
          bb.push(b);
      }
      assert(bb.length == dataUsedBits);
      const dataCapacityBits = _QrCode.getNumDataCodewords(version, ecl) * 8;
      assert(bb.length <= dataCapacityBits);
      appendBits(0, Math.min(4, dataCapacityBits - bb.length), bb);
      appendBits(0, (8 - bb.length % 8) % 8, bb);
      assert(bb.length % 8 == 0);
      for (let padByte = 236; bb.length < dataCapacityBits; padByte ^= 236 ^ 17)
        appendBits(padByte, 8, bb);
      let dataCodewords = [];
      while (dataCodewords.length * 8 < bb.length)
        dataCodewords.push(0);
      bb.forEach((b, i) => dataCodewords[i >>> 3] |= b << 7 - (i & 7));
      return new _QrCode(version, ecl, dataCodewords, mask);
    }
    /*-- Accessor methods --*/
    // Returns the color of the module (pixel) at the given coordinates, which is false
    // for light or true for dark. The top left corner has the coordinates (x=0, y=0).
    // If the given coordinates are out of bounds, then false (light) is returned.
    getModule(x, y) {
      return 0 <= x && x < this.size && 0 <= y && y < this.size && this.modules[y][x];
    }
    // Modified to expose modules for easy access
    getModules() {
      return this.modules;
    }
    /*-- Private helper methods for constructor: Drawing function modules --*/
    // Reads this object's version field, and draws and marks all function modules.
    drawFunctionPatterns() {
      for (let i = 0; i < this.size; i++) {
        this.setFunctionModule(6, i, i % 2 == 0);
        this.setFunctionModule(i, 6, i % 2 == 0);
      }
      this.drawFinderPattern(3, 3);
      this.drawFinderPattern(this.size - 4, 3);
      this.drawFinderPattern(3, this.size - 4);
      const alignPatPos = this.getAlignmentPatternPositions();
      const numAlign = alignPatPos.length;
      for (let i = 0; i < numAlign; i++) {
        for (let j = 0; j < numAlign; j++) {
          if (!(i == 0 && j == 0 || i == 0 && j == numAlign - 1 || i == numAlign - 1 && j == 0))
            this.drawAlignmentPattern(alignPatPos[i], alignPatPos[j]);
        }
      }
      this.drawFormatBits(0);
      this.drawVersion();
    }
    // Draws two copies of the format bits (with its own error correction code)
    // based on the given mask and this object's error correction level field.
    drawFormatBits(mask) {
      const data = this.errorCorrectionLevel.formatBits << 3 | mask;
      let rem = data;
      for (let i = 0; i < 10; i++)
        rem = rem << 1 ^ (rem >>> 9) * 1335;
      const bits = (data << 10 | rem) ^ 21522;
      assert(bits >>> 15 == 0);
      for (let i = 0; i <= 5; i++)
        this.setFunctionModule(8, i, getBit(bits, i));
      this.setFunctionModule(8, 7, getBit(bits, 6));
      this.setFunctionModule(8, 8, getBit(bits, 7));
      this.setFunctionModule(7, 8, getBit(bits, 8));
      for (let i = 9; i < 15; i++)
        this.setFunctionModule(14 - i, 8, getBit(bits, i));
      for (let i = 0; i < 8; i++)
        this.setFunctionModule(this.size - 1 - i, 8, getBit(bits, i));
      for (let i = 8; i < 15; i++)
        this.setFunctionModule(8, this.size - 15 + i, getBit(bits, i));
      this.setFunctionModule(8, this.size - 8, true);
    }
    // Draws two copies of the version bits (with its own error correction code),
    // based on this object's version field, iff 7 <= version <= 40.
    drawVersion() {
      if (this.version < 7)
        return;
      let rem = this.version;
      for (let i = 0; i < 12; i++)
        rem = rem << 1 ^ (rem >>> 11) * 7973;
      const bits = this.version << 12 | rem;
      assert(bits >>> 18 == 0);
      for (let i = 0; i < 18; i++) {
        const color = getBit(bits, i);
        const a = this.size - 11 + i % 3;
        const b = Math.floor(i / 3);
        this.setFunctionModule(a, b, color);
        this.setFunctionModule(b, a, color);
      }
    }
    // Draws a 9*9 finder pattern including the border separator,
    // with the center module at (x, y). Modules can be out of bounds.
    drawFinderPattern(x, y) {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          const xx = x + dx;
          const yy = y + dy;
          if (0 <= xx && xx < this.size && 0 <= yy && yy < this.size)
            this.setFunctionModule(xx, yy, dist != 2 && dist != 4);
        }
      }
    }
    // Draws a 5*5 alignment pattern, with the center module
    // at (x, y). All modules must be in bounds.
    drawAlignmentPattern(x, y) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++)
          this.setFunctionModule(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) != 1);
      }
    }
    // Sets the color of a module and marks it as a function module.
    // Only used by the constructor. Coordinates must be in bounds.
    setFunctionModule(x, y, isDark) {
      this.modules[y][x] = isDark;
      this.isFunction[y][x] = true;
    }
    /*-- Private helper methods for constructor: Codewords and masking --*/
    // Returns a new byte string representing the given data with the appropriate error correction
    // codewords appended to it, based on this object's version and error correction level.
    addEccAndInterleave(data) {
      const ver = this.version;
      const ecl = this.errorCorrectionLevel;
      if (data.length != _QrCode.getNumDataCodewords(ver, ecl))
        throw new RangeError("Invalid argument");
      const numBlocks = _QrCode.NUM_ERROR_CORRECTION_BLOCKS[ecl.ordinal][ver];
      const blockEccLen = _QrCode.ECC_CODEWORDS_PER_BLOCK[ecl.ordinal][ver];
      const rawCodewords = Math.floor(_QrCode.getNumRawDataModules(ver) / 8);
      const numShortBlocks = numBlocks - rawCodewords % numBlocks;
      const shortBlockLen = Math.floor(rawCodewords / numBlocks);
      let blocks = [];
      const rsDiv = _QrCode.reedSolomonComputeDivisor(blockEccLen);
      for (let i = 0, k = 0; i < numBlocks; i++) {
        let dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
        k += dat.length;
        const ecc = _QrCode.reedSolomonComputeRemainder(dat, rsDiv);
        if (i < numShortBlocks)
          dat.push(0);
        blocks.push(dat.concat(ecc));
      }
      let result = [];
      for (let i = 0; i < blocks[0].length; i++) {
        blocks.forEach((block, j) => {
          if (i != shortBlockLen - blockEccLen || j >= numShortBlocks)
            result.push(block[i]);
        });
      }
      assert(result.length == rawCodewords);
      return result;
    }
    // Draws the given sequence of 8-bit codewords (data and error correction) onto the entire
    // data area of this QR Code. Function modules need to be marked off before this is called.
    drawCodewords(data) {
      if (data.length != Math.floor(_QrCode.getNumRawDataModules(this.version) / 8))
        throw new RangeError("Invalid argument");
      let i = 0;
      for (let right = this.size - 1; right >= 1; right -= 2) {
        if (right == 6)
          right = 5;
        for (let vert = 0; vert < this.size; vert++) {
          for (let j = 0; j < 2; j++) {
            const x = right - j;
            const upward = (right + 1 & 2) == 0;
            const y = upward ? this.size - 1 - vert : vert;
            if (!this.isFunction[y][x] && i < data.length * 8) {
              this.modules[y][x] = getBit(data[i >>> 3], 7 - (i & 7));
              i++;
            }
          }
        }
      }
      assert(i == data.length * 8);
    }
    // XORs the codeword modules in this QR Code with the given mask pattern.
    // The function modules must be marked and the codeword bits must be drawn
    // before masking. Due to the arithmetic of XOR, calling applyMask() with
    // the same mask value a second time will undo the mask. A final well-formed
    // QR Code needs exactly one (not zero, two, etc.) mask applied.
    applyMask(mask) {
      if (mask < 0 || mask > 7)
        throw new RangeError("Mask value out of range");
      for (let y = 0; y < this.size; y++) {
        for (let x = 0; x < this.size; x++) {
          let invert;
          switch (mask) {
            case 0:
              invert = (x + y) % 2 == 0;
              break;
            case 1:
              invert = y % 2 == 0;
              break;
            case 2:
              invert = x % 3 == 0;
              break;
            case 3:
              invert = (x + y) % 3 == 0;
              break;
            case 4:
              invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 == 0;
              break;
            case 5:
              invert = x * y % 2 + x * y % 3 == 0;
              break;
            case 6:
              invert = (x * y % 2 + x * y % 3) % 2 == 0;
              break;
            case 7:
              invert = ((x + y) % 2 + x * y % 3) % 2 == 0;
              break;
            default:
              throw new Error("Unreachable");
          }
          if (!this.isFunction[y][x] && invert)
            this.modules[y][x] = !this.modules[y][x];
        }
      }
    }
    // Calculates and returns the penalty score based on state of this QR Code's current modules.
    // This is used by the automatic mask choice algorithm to find the mask pattern that yields the lowest score.
    getPenaltyScore() {
      let result = 0;
      for (let y = 0; y < this.size; y++) {
        let runColor = false;
        let runX = 0;
        let runHistory = [0, 0, 0, 0, 0, 0, 0];
        for (let x = 0; x < this.size; x++) {
          if (this.modules[y][x] == runColor) {
            runX++;
            if (runX == 5)
              result += _QrCode.PENALTY_N1;
            else if (runX > 5)
              result++;
          } else {
            this.finderPenaltyAddHistory(runX, runHistory);
            if (!runColor)
              result += this.finderPenaltyCountPatterns(runHistory) * _QrCode.PENALTY_N3;
            runColor = this.modules[y][x];
            runX = 1;
          }
        }
        result += this.finderPenaltyTerminateAndCount(runColor, runX, runHistory) * _QrCode.PENALTY_N3;
      }
      for (let x = 0; x < this.size; x++) {
        let runColor = false;
        let runY = 0;
        let runHistory = [0, 0, 0, 0, 0, 0, 0];
        for (let y = 0; y < this.size; y++) {
          if (this.modules[y][x] == runColor) {
            runY++;
            if (runY == 5)
              result += _QrCode.PENALTY_N1;
            else if (runY > 5)
              result++;
          } else {
            this.finderPenaltyAddHistory(runY, runHistory);
            if (!runColor)
              result += this.finderPenaltyCountPatterns(runHistory) * _QrCode.PENALTY_N3;
            runColor = this.modules[y][x];
            runY = 1;
          }
        }
        result += this.finderPenaltyTerminateAndCount(runColor, runY, runHistory) * _QrCode.PENALTY_N3;
      }
      for (let y = 0; y < this.size - 1; y++) {
        for (let x = 0; x < this.size - 1; x++) {
          const color = this.modules[y][x];
          if (color == this.modules[y][x + 1] && color == this.modules[y + 1][x] && color == this.modules[y + 1][x + 1])
            result += _QrCode.PENALTY_N2;
        }
      }
      let dark = 0;
      for (const row of this.modules)
        dark = row.reduce((sum, color) => sum + (color ? 1 : 0), dark);
      const total = this.size * this.size;
      const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
      assert(0 <= k && k <= 9);
      result += k * _QrCode.PENALTY_N4;
      assert(0 <= result && result <= 2568888);
      return result;
    }
    /*-- Private helper functions --*/
    // Returns an ascending list of positions of alignment patterns for this version number.
    // Each position is in the range [0,177), and are used on both the x and y axes.
    // This could be implemented as lookup table of 40 variable-length lists of integers.
    getAlignmentPatternPositions() {
      if (this.version == 1)
        return [];
      else {
        const numAlign = Math.floor(this.version / 7) + 2;
        const step = this.version == 32 ? 26 : Math.ceil((this.version * 4 + 4) / (numAlign * 2 - 2)) * 2;
        let result = [6];
        for (let pos = this.size - 7; result.length < numAlign; pos -= step)
          result.splice(1, 0, pos);
        return result;
      }
    }
    // Returns the number of data bits that can be stored in a QR Code of the given version number, after
    // all function modules are excluded. This includes remainder bits, so it might not be a multiple of 8.
    // The result is in the range [208, 29648]. This could be implemented as a 40-entry lookup table.
    static getNumRawDataModules(ver) {
      if (ver < _QrCode.MIN_VERSION || ver > _QrCode.MAX_VERSION)
        throw new RangeError("Version number out of range");
      let result = (16 * ver + 128) * ver + 64;
      if (ver >= 2) {
        const numAlign = Math.floor(ver / 7) + 2;
        result -= (25 * numAlign - 10) * numAlign - 55;
        if (ver >= 7)
          result -= 36;
      }
      assert(208 <= result && result <= 29648);
      return result;
    }
    // Returns the number of 8-bit data (i.e. not error correction) codewords contained in any
    // QR Code of the given version number and error correction level, with remainder bits discarded.
    // This stateless pure function could be implemented as a (40*4)-cell lookup table.
    static getNumDataCodewords(ver, ecl) {
      return Math.floor(_QrCode.getNumRawDataModules(ver) / 8) - _QrCode.ECC_CODEWORDS_PER_BLOCK[ecl.ordinal][ver] * _QrCode.NUM_ERROR_CORRECTION_BLOCKS[ecl.ordinal][ver];
    }
    // Returns a Reed-Solomon ECC generator polynomial for the given degree. This could be
    // implemented as a lookup table over all possible parameter values, instead of as an algorithm.
    static reedSolomonComputeDivisor(degree) {
      if (degree < 1 || degree > 255)
        throw new RangeError("Degree out of range");
      let result = [];
      for (let i = 0; i < degree - 1; i++)
        result.push(0);
      result.push(1);
      let root = 1;
      for (let i = 0; i < degree; i++) {
        for (let j = 0; j < result.length; j++) {
          result[j] = _QrCode.reedSolomonMultiply(result[j], root);
          if (j + 1 < result.length)
            result[j] ^= result[j + 1];
        }
        root = _QrCode.reedSolomonMultiply(root, 2);
      }
      return result;
    }
    // Returns the Reed-Solomon error correction codeword for the given data and divisor polynomials.
    static reedSolomonComputeRemainder(data, divisor) {
      let result = divisor.map((_) => 0);
      for (const b of data) {
        const factor = b ^ result.shift();
        result.push(0);
        divisor.forEach((coef, i) => result[i] ^= _QrCode.reedSolomonMultiply(coef, factor));
      }
      return result;
    }
    // Returns the product of the two given field elements modulo GF(2^8/0x11D). The arguments and result
    // are unsigned 8-bit integers. This could be implemented as a lookup table of 256*256 entries of uint8.
    static reedSolomonMultiply(x, y) {
      if (x >>> 8 != 0 || y >>> 8 != 0)
        throw new RangeError("Byte out of range");
      let z = 0;
      for (let i = 7; i >= 0; i--) {
        z = z << 1 ^ (z >>> 7) * 285;
        z ^= (y >>> i & 1) * x;
      }
      assert(z >>> 8 == 0);
      return z;
    }
    // Can only be called immediately after a light run is added, and
    // returns either 0, 1, or 2. A helper function for getPenaltyScore().
    finderPenaltyCountPatterns(runHistory) {
      const n = runHistory[1];
      assert(n <= this.size * 3);
      const core = n > 0 && runHistory[2] == n && runHistory[3] == n * 3 && runHistory[4] == n && runHistory[5] == n;
      return (core && runHistory[0] >= n * 4 && runHistory[6] >= n ? 1 : 0) + (core && runHistory[6] >= n * 4 && runHistory[0] >= n ? 1 : 0);
    }
    // Must be called at the end of a line (row or column) of modules. A helper function for getPenaltyScore().
    finderPenaltyTerminateAndCount(currentRunColor, currentRunLength, runHistory) {
      if (currentRunColor) {
        this.finderPenaltyAddHistory(currentRunLength, runHistory);
        currentRunLength = 0;
      }
      currentRunLength += this.size;
      this.finderPenaltyAddHistory(currentRunLength, runHistory);
      return this.finderPenaltyCountPatterns(runHistory);
    }
    // Pushes the given value to the front and drops the last value. A helper function for getPenaltyScore().
    finderPenaltyAddHistory(currentRunLength, runHistory) {
      if (runHistory[0] == 0)
        currentRunLength += this.size;
      runHistory.pop();
      runHistory.unshift(currentRunLength);
    }
  };
  /*-- Constants and tables --*/
  // The minimum version number supported in the QR Code Model 2 standard.
  _QrCode.MIN_VERSION = 1;
  // The maximum version number supported in the QR Code Model 2 standard.
  _QrCode.MAX_VERSION = 40;
  // For use in getPenaltyScore(), when evaluating which mask is best.
  _QrCode.PENALTY_N1 = 3;
  _QrCode.PENALTY_N2 = 3;
  _QrCode.PENALTY_N3 = 40;
  _QrCode.PENALTY_N4 = 10;
  _QrCode.ECC_CODEWORDS_PER_BLOCK = [
    // Version: (note that index 0 is for padding, and is set to an illegal value)
    //0,  1,  2,  3,  4,  5,  6,  7,  8,  9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40    Error correction level
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // Low
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    // Medium
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    // Quartile
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
    // High
  ];
  _QrCode.NUM_ERROR_CORRECTION_BLOCKS = [
    // Version: (note that index 0 is for padding, and is set to an illegal value)
    //0, 1, 2, 3, 4, 5, 6, 7, 8, 9,10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40    Error correction level
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    // Low
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    // Medium
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    // Quartile
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
    // High
  ];
  let QrCode = _QrCode;
  qrcodegen2.QrCode = _QrCode;
  function appendBits(val, len, bb) {
    if (len < 0 || len > 31 || val >>> len != 0)
      throw new RangeError("Value out of range");
    for (let i = len - 1; i >= 0; i--)
      bb.push(val >>> i & 1);
  }
  function getBit(x, i) {
    return (x >>> i & 1) != 0;
  }
  function assert(cond) {
    if (!cond)
      throw new Error("Assertion error");
  }
  const _QrSegment = class _QrSegment {
    /*-- Constructor (low level) and fields --*/
    // Creates a new QR Code segment with the given attributes and data.
    // The character count (numChars) must agree with the mode and the bit buffer length,
    // but the constraint isn't checked. The given bit buffer is cloned and stored.
    constructor(mode, numChars, bitData) {
      this.mode = mode;
      this.numChars = numChars;
      this.bitData = bitData;
      if (numChars < 0)
        throw new RangeError("Invalid argument");
      this.bitData = bitData.slice();
    }
    /*-- Static factory functions (mid level) --*/
    // Returns a segment representing the given binary data encoded in
    // byte mode. All input byte arrays are acceptable. Any text string
    // can be converted to UTF-8 bytes and encoded as a byte mode segment.
    static makeBytes(data) {
      let bb = [];
      for (const b of data)
        appendBits(b, 8, bb);
      return new _QrSegment(_QrSegment.Mode.BYTE, data.length, bb);
    }
    // Returns a segment representing the given string of decimal digits encoded in numeric mode.
    static makeNumeric(digits) {
      if (!_QrSegment.isNumeric(digits))
        throw new RangeError("String contains non-numeric characters");
      let bb = [];
      for (let i = 0; i < digits.length; ) {
        const n = Math.min(digits.length - i, 3);
        appendBits(parseInt(digits.substring(i, i + n), 10), n * 3 + 1, bb);
        i += n;
      }
      return new _QrSegment(_QrSegment.Mode.NUMERIC, digits.length, bb);
    }
    // Returns a segment representing the given text string encoded in alphanumeric mode.
    // The characters allowed are: 0 to 9, A to Z (uppercase only), space,
    // dollar, percent, asterisk, plus, hyphen, period, slash, colon.
    static makeAlphanumeric(text) {
      if (!_QrSegment.isAlphanumeric(text))
        throw new RangeError("String contains unencodable characters in alphanumeric mode");
      let bb = [];
      let i;
      for (i = 0; i + 2 <= text.length; i += 2) {
        let temp = _QrSegment.ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)) * 45;
        temp += _QrSegment.ALPHANUMERIC_CHARSET.indexOf(text.charAt(i + 1));
        appendBits(temp, 11, bb);
      }
      if (i < text.length)
        appendBits(_QrSegment.ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)), 6, bb);
      return new _QrSegment(_QrSegment.Mode.ALPHANUMERIC, text.length, bb);
    }
    // Returns a new mutable list of zero or more segments to represent the given Unicode text string.
    // The result may use various segment modes and switch modes to optimize the length of the bit stream.
    static makeSegments(text) {
      if (text == "")
        return [];
      else if (_QrSegment.isNumeric(text))
        return [_QrSegment.makeNumeric(text)];
      else if (_QrSegment.isAlphanumeric(text))
        return [_QrSegment.makeAlphanumeric(text)];
      else
        return [_QrSegment.makeBytes(_QrSegment.toUtf8ByteArray(text))];
    }
    // Returns a segment representing an Extended Channel Interpretation
    // (ECI) designator with the given assignment value.
    static makeEci(assignVal) {
      let bb = [];
      if (assignVal < 0)
        throw new RangeError("ECI assignment value out of range");
      else if (assignVal < 1 << 7)
        appendBits(assignVal, 8, bb);
      else if (assignVal < 1 << 14) {
        appendBits(2, 2, bb);
        appendBits(assignVal, 14, bb);
      } else if (assignVal < 1e6) {
        appendBits(6, 3, bb);
        appendBits(assignVal, 21, bb);
      } else
        throw new RangeError("ECI assignment value out of range");
      return new _QrSegment(_QrSegment.Mode.ECI, 0, bb);
    }
    // Tests whether the given string can be encoded as a segment in numeric mode.
    // A string is encodable iff each character is in the range 0 to 9.
    static isNumeric(text) {
      return _QrSegment.NUMERIC_REGEX.test(text);
    }
    // Tests whether the given string can be encoded as a segment in alphanumeric mode.
    // A string is encodable iff each character is in the following set: 0 to 9, A to Z
    // (uppercase only), space, dollar, percent, asterisk, plus, hyphen, period, slash, colon.
    static isAlphanumeric(text) {
      return _QrSegment.ALPHANUMERIC_REGEX.test(text);
    }
    /*-- Methods --*/
    // Returns a new copy of the data bits of this segment.
    getData() {
      return this.bitData.slice();
    }
    // (Package-private) Calculates and returns the number of bits needed to encode the given segments at
    // the given version. The result is infinity if a segment has too many characters to fit its length field.
    static getTotalBits(segs, version) {
      let result = 0;
      for (const seg of segs) {
        const ccbits = seg.mode.numCharCountBits(version);
        if (seg.numChars >= 1 << ccbits)
          return Infinity;
        result += 4 + ccbits + seg.bitData.length;
      }
      return result;
    }
    // Returns a new array of bytes representing the given string encoded in UTF-8.
    static toUtf8ByteArray(str) {
      str = encodeURI(str);
      let result = [];
      for (let i = 0; i < str.length; i++) {
        if (str.charAt(i) != "%")
          result.push(str.charCodeAt(i));
        else {
          result.push(parseInt(str.substring(i + 1, i + 3), 16));
          i += 2;
        }
      }
      return result;
    }
  };
  /*-- Constants --*/
  // Describes precisely all strings that are encodable in numeric mode.
  _QrSegment.NUMERIC_REGEX = /^[0-9]*$/;
  // Describes precisely all strings that are encodable in alphanumeric mode.
  _QrSegment.ALPHANUMERIC_REGEX = /^[A-Z0-9 $%*+.\/:-]*$/;
  // The set of all legal characters in alphanumeric mode,
  // where each character value maps to the index in the string.
  _QrSegment.ALPHANUMERIC_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  let QrSegment = _QrSegment;
  qrcodegen2.QrSegment = _QrSegment;
})(qrcodegen || (qrcodegen = {}));
((qrcodegen2) => {
  let QrCode;
  ((QrCode2) => {
    const _Ecc = class _Ecc {
      // The QR Code can tolerate about 30% erroneous codewords
      /*-- Constructor and fields --*/
      constructor(ordinal, formatBits) {
        this.ordinal = ordinal;
        this.formatBits = formatBits;
      }
    };
    /*-- Constants --*/
    _Ecc.LOW = new _Ecc(0, 1);
    // The QR Code can tolerate about  7% erroneous codewords
    _Ecc.MEDIUM = new _Ecc(1, 0);
    // The QR Code can tolerate about 15% erroneous codewords
    _Ecc.QUARTILE = new _Ecc(2, 3);
    // The QR Code can tolerate about 25% erroneous codewords
    _Ecc.HIGH = new _Ecc(3, 2);
    let Ecc = _Ecc;
    QrCode2.Ecc = _Ecc;
  })(QrCode = qrcodegen2.QrCode || (qrcodegen2.QrCode = {}));
})(qrcodegen || (qrcodegen = {}));
((qrcodegen2) => {
  let QrSegment;
  ((QrSegment2) => {
    const _Mode = class _Mode {
      /*-- Constructor and fields --*/
      constructor(modeBits, numBitsCharCount) {
        this.modeBits = modeBits;
        this.numBitsCharCount = numBitsCharCount;
      }
      /*-- Method --*/
      // (Package-private) Returns the bit width of the character count field for a segment in
      // this mode in a QR Code at the given version number. The result is in the range [0, 16].
      numCharCountBits(ver) {
        return this.numBitsCharCount[Math.floor((ver + 7) / 17)];
      }
    };
    /*-- Constants --*/
    _Mode.NUMERIC = new _Mode(1, [10, 12, 14]);
    _Mode.ALPHANUMERIC = new _Mode(2, [9, 11, 13]);
    _Mode.BYTE = new _Mode(4, [8, 16, 16]);
    _Mode.KANJI = new _Mode(8, [8, 10, 12]);
    _Mode.ECI = new _Mode(7, [0, 0, 0]);
    let Mode = _Mode;
    QrSegment2.Mode = _Mode;
  })(QrSegment = qrcodegen2.QrSegment || (qrcodegen2.QrSegment = {}));
})(qrcodegen || (qrcodegen = {}));
var qrcodegen_default = qrcodegen;





import type { TableBill } from "./service-desk";

const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value);

export type BillPrintPaperWidth = "58mm" | "80mm" | "A4" | "full";

export interface BillPrintOptions {
  paperWidth?: BillPrintPaperWidth;
  isEstimate?: boolean;
  includeUpiQr?: boolean;
  upiUri?: string;
  channel?: "DineIn" | "Takeaway" | "CarSide" | "Delivery";
  payeeName?: string;
  payeeVpa?: string;
  upiReference?: string;
  restaurantName?: string;
  restaurantAddress?: string;
  restaurantContactPhone?: string;
  restaurantContactEmail?: string;
  restaurantGstin?: string;
}

export function cleanBillDetail(value?: string | null): string {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || trimmed.toLowerCase() === "not provided") {
    return "";
  }
  return trimmed;
}

export function isGuidLike(value?: string | null): boolean {
  const trimmed = String(value ?? "").trim();
  return (
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) ||
    /^[0-9a-f]{32}$/i.test(trimmed)
  );
}

export function numericCodeFromId(value?: string | null): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "000000";
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i += 1) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const num = (hash % 900000) + 100000;
  return String(num);
}

export function formatShareDescription(description?: string | null): string {
  const clean = cleanBillDetail(description);
  if (!clean) return "";
  return clean
    .replace(/\s*·\s*source receipt\s+[0-9a-f-]{8,36}/gi, " · Split bill")
    .trim();
}

export function resolveBillNumber(bill: Pick<TableBill, "id" | "billNumber">): string {
  const explicit = cleanBillDetail(bill.billNumber);
  if (explicit && !isGuidLike(explicit)) return explicit;
  return bill.id ? `BILL-${numericCodeFromId(bill.id)}` : "BILL";
}

export function formatBillTimestampIst(utc?: string | null): string {
  if (!utc) return "Timestamp unavailable";
  const parsed = new Date(utc);
  if (Number.isNaN(parsed.getTime())) return "Timestamp unavailable";
  return `${parsed.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

export function resolveBillRoundOff(bill: Pick<TableBill, "roundOff" | "totalAmount" | "subtotal" | "discount" | "tax" | "packagingCharge" | "leftoverPackingCharge">): number {
  if (typeof bill.roundOff === "number" && Number.isFinite(bill.roundOff)) {
    return Math.round(bill.roundOff * 100) / 100;
  }
  const computedNet =
    (bill.subtotal || 0) -
    (bill.discount || 0) +
    (bill.tax || 0) +
    (bill.packagingCharge || 0) +
    (bill.leftoverPackingCharge || 0);
  return Math.round(((bill.totalAmount || 0) - computedNet) * 100) / 100;
}

export interface ChargeableOrderLine {
  id: string;
  orderNumber: number;
  status: string;
  items: {
    id: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    isRefill?: boolean;
  }[];
}

export function getChargeableBillOrders(bill: Pick<TableBill, "orders">): ChargeableOrderLine[] {
  return (bill.orders || [])
    .filter((o) => o.status !== "Cancelled" && o.status !== "Rejected")
    .map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      items: (o.items || [])
        .map((i) => {
          const qty = i.isCancelled ? 0 : Math.max(0, (i.quantity || 0) - (i.cancelledQuantity ?? 0));
          return {
            id: i.id,
            name: i.name,
            quantity: qty,
            unitPrice: i.unitPrice || 0,
            lineTotal: qty * (i.unitPrice || 0),
            isRefill: i.isRefill,
          };
        })
        .filter((i) => i.quantity > 0),
    }))
    .filter((o) => o.items.length > 0);
}

export function generateUpiUri(params: {
  payeeVpa: string;
  payeeName: string;
  amount: number;
  reference: string;
  note?: string;
}): string {
  const vpa = params.payeeVpa.trim();
  const name = params.payeeName.trim();
  const am = params.amount.toFixed(2);
  const ref = params.reference.trim();
  const tn = (params.note || `Bill ${ref}`).trim();

  return `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(name)}&am=${am}&cu=INR&tr=${encodeURIComponent(ref)}&tn=${encodeURIComponent(tn)}`;
}

export function generateQrSvg(text: string, pixelSize: number = 160): string {
  try {
    const qr = (qrcodegen as any).QrCode.encodeText(text, (qrcodegen as any).QrCode.Ecc.MEDIUM);
    const size = qr.size;
    const margin = 2;
    let path = "";
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (qr.getModule(x, y)) {
          path += `M${x + margin},${y + margin}h1v1h-1z `;
        }
      }
    }
    const fullSize = size + margin * 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fullSize} ${fullSize}" width="${pixelSize}" height="${pixelSize}" role="img"><rect width="${fullSize}" height="${fullSize}" fill="white"/><path d="${path.trim()}" fill="black"/></svg>`;
  } catch {
    return "";
  }
}

export function shouldSuppressUpiQr(bill: TableBill, channel?: string): boolean {
  if (bill.status === "Settled" || bill.status === "Cancelled") return true;

  const paymentsSum = (bill.payments || []).reduce((s, p) => s + (p.amount || 0), 0);
  const paidAmount = Math.max(paymentsSum, bill.paidAmount || 0);
  const remaining = bill.remainingAmount !== undefined ? bill.remainingAmount : bill.totalAmount - paidAmount;
  if (remaining <= 0) return true;

  // Split parent bill where shares have been allocated to sub-bills
  if (bill.splitAtUtc || (bill as any).isSplitParent) return true;

  // Marketplace-prepaid orders (Swiggy, Zomato, etc.)
  if (
    bill.paymentMethod === "MarketplaceCollected" ||
    (bill as any).channel === "Swiggy" ||
    (bill as any).channel === "Zomato" ||
    channel === "Swiggy" ||
    channel === "Zomato"
  ) {
    return true;
  }

  return false;
}

export function invoiceDetails(bill: TableBill) {
  return [
    bill.legalName,
    bill.registeredAddress,
    bill.registeredState,
    bill.businessRegistration && "Registration " + bill.businessRegistration,
    bill.fssaiNumber && "FSSAI " + bill.fssaiNumber,
  ].filter((line): line is string => Boolean(line));
}

export function invoiceTaxes(bill: TableBill): [string,number][] {
  if (bill.igst != null) return [["IGST", bill.igst]];
  if (bill.cgst != null && bill.sgst != null) return [["CGST",bill.cgst],["SGST",bill.sgst]];
  return [["Tax",bill.tax]];
}

function invoiceDetailsHtml(bill: TableBill) {
  return invoiceDetails(bill).map(line => '<p style="text-align:center;overflow-wrap:anywhere">' + escape(line) + '</p>').join("");
}

function invoiceTaxesHtml(bill: TableBill) {
  return invoiceTaxes(bill).map(([name,value]) => '<tr><td>' + name + '</td><td class="num">' + escape(money(value)) + '</td></tr>').join("");
}

export function customerBillHtml(bill: TableBill, options: BillPrintOptions = {}): string {
  const billNumber = resolveBillNumber(bill);
  const {
    paperWidth = "80mm",
    channel = "DineIn",
    includeUpiQr = false,
    upiReference: rawUpiReference,
  } = options;
  const cleanedRef = cleanBillDetail(rawUpiReference);
  const upiReference = cleanedRef && !isGuidLike(cleanedRef) ? cleanedRef : billNumber;

  const restaurantName = cleanBillDetail(bill.restaurantName) || cleanBillDetail(options.restaurantName);
  const restaurantAddress = cleanBillDetail(bill.restaurantAddress) || cleanBillDetail(options.restaurantAddress);
  const restaurantPhone = bill.hideContact ? "" : cleanBillDetail(bill.restaurantContactPhone) || cleanBillDetail(options.restaurantContactPhone);
  const restaurantEmail = bill.hideContact ? "" : cleanBillDetail(bill.restaurantContactEmail) || cleanBillDetail(options.restaurantContactEmail);
  const restaurantGstin = cleanBillDetail(bill.restaurantGstin) || cleanBillDetail(options.restaurantGstin);
  const billTimestamp = formatBillTimestampIst(bill.createdAtUtc);
  const groupLabel = cleanBillDetail(bill.groupLabel);
  const shareDescription = formatShareDescription(bill.shareDescription);
  const orders = getChargeableBillOrders(bill);

  const paymentsList = bill.payments || [];
  const paymentsSum = paymentsList.reduce((s, p) => s + (p.amount || 0), 0);
  const totalPaid = Math.max(paymentsSum, bill.paidAmount || 0);
  const balanceDue =
    bill.remainingAmount !== undefined ? Math.max(0, bill.remainingAmount) : Math.max(0, bill.totalAmount - totalPaid);

  const packagingCharge = bill.packagingCharge || 0;
  const leftoverPacking = bill.leftoverPackingCharge || 0;
  const roundOff = resolveBillRoundOff(bill);

  const resolvedPayeeVpa = cleanBillDetail(options.payeeVpa);
  const resolvedPayeeName = cleanBillDetail(options.payeeName) || restaurantName || "Merchant";
  const suppressQr = shouldSuppressUpiQr(bill, channel);

  let upiUri = cleanBillDetail(options.upiUri);
  let qrSvgMarkup = "";

  if (includeUpiQr && !suppressQr && balanceDue > 0 && (upiUri || resolvedPayeeVpa)) {
    if (!upiUri && resolvedPayeeVpa) {
      upiUri = generateUpiUri({
        payeeVpa: resolvedPayeeVpa,
        payeeName: resolvedPayeeName,
        amount: balanceDue,
        reference: upiReference,
        note: `Bill ${bill.tableNumber ? `Table ${bill.tableNumber}` : billNumber}`,
      });
    }
    if (upiUri) {
      qrSvgMarkup = generateQrSvg(upiUri, paperWidth === "58mm" ? 130 : paperWidth === "80mm" ? 160 : 180);
    }
  }

  const is58 = paperWidth === "58mm";
  const is80 = paperWidth === "80mm";
  const isA4 = paperWidth === "A4" || paperWidth === "full";
  const pageRule = is58 ? "58mm auto" : is80 ? "80mm auto" : "A4 portrait";
  const pageMargin = is58 ? "2mm" : is80 ? "3mm" : "12mm";
  const maxWidth = is58 ? "54mm" : is80 ? "74mm" : "186mm";
  const printWidth = is58 ? "58mm" : is80 ? "80mm" : "100%";

  const channelLabel =
    channel === "CarSide"
      ? "Car-Side Delivery"
      : channel === "Takeaway"
        ? "Parcel Counter"
        : channel === "Delivery"
          ? "Direct Delivery"
          : "Dine-In";

  const contactParts = [restaurantPhone ? `Tel: ${escape(restaurantPhone)}` : "", restaurantEmail ? escape(restaurantEmail) : ""].filter(Boolean);

  return `<!doctype html><html><head><meta charset="utf-8">
  <title>Customer Bill ${escape(billNumber)}</title>
  <style>
    @page { size: ${pageRule}; margin: ${pageMargin}; }
    * { box-sizing: border-box; }
    body { font: ${is58 ? "10.5px" : is80 ? "12px" : "13px"}/1.45 system-ui, -apple-system, sans-serif; color: #111; background: white; margin: ${isA4 ? "16px" : "4px"}; }
    main { max-width: ${maxWidth}; margin: 0 auto; }
    .header { text-align: center; border-bottom: ${isA4 ? "2px solid #111" : "1px dashed #666"}; padding-bottom: 8px; margin-bottom: 8px; }
    h1 { font-size: ${is58 ? "14px" : is80 ? "17px" : "22px"}; margin: 0 0 3px 0; line-height: 1.2; }
    .sub { font-size: ${is58 ? "9.5px" : is80 ? "11px" : "12px"}; color: #444; margin: 1px 0; overflow-wrap: anywhere; }
    .doc-title { display: inline-block; margin: 5px 0 3px 0; font-size: ${is58 ? "10px" : "11px"}; font-weight: 700; letter-spacing: 0.04em; background: #f3f4f6; border: 1px solid #d1d5db; border-radius: 4px; padding: 2px 8px; }
    .meta-grid { display: ${isA4 ? "grid" : "block"}; grid-template-columns: ${isA4 ? "1fr 1fr" : "none"}; gap: 4px 16px; font-size: ${is58 ? "10px" : is80 ? "11.5px" : "12.5px"}; margin: 6px 0 10px 0; padding-bottom: 6px; border-bottom: 1px dashed #999; }
    .meta-line { margin: 2px 0; }
    h2 { font-size: ${is58 ? "11px" : is80 ? "12.5px" : "14px"}; margin: 8px 0 4px 0; padding-bottom: 2px; border-bottom: 1px dashed #ccc; }
    table { width: 100%; border-collapse: collapse; margin: 4px 0; font-size: ${is58 ? "10px" : is80 ? "11.5px" : "12.5px"}; }
    th { font-weight: 700; border-bottom: 1px solid #bbb; padding: 4px 2px; text-align: left; }
    td { padding: 4px 2px; text-align: left; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .summary-table { margin-top: 8px; border-top: 1px dashed #999; }
    .summary-table td { padding: 3px 2px; }
    .total-row td { font-size: ${is58 ? "12px" : is80 ? "14px" : "15px"}; font-weight: 700; border-top: 1px solid #111; border-bottom: 1px solid #111; padding: 5px 2px; }
    .due-row td { font-size: ${is58 ? "12.5px" : is80 ? "14.5px" : "16px"}; font-weight: 700; background: #f3f4f6; padding: 6px 4px; }
    .upi-box { margin-top: 12px; padding: ${is58 ? "6px" : "10px"}; border: 1px dashed #555; text-align: center; border-radius: 6px; break-inside: avoid; }
    .upi-qr { display: flex; justify-content: center; margin: 6px auto; }
    .upi-btn { display: inline-block; margin-top: 6px; padding: 4px 10px; background: #16a34a; color: white; text-decoration: none; border-radius: 4px; font-weight: 700; font-size: 11px; }
    @media print {
      body { margin: 0; }
      main { max-width: ${isA4 ? "none" : printWidth}; width: ${printWidth}; }
      .upi-btn { display: none; }
      tr { break-inside: avoid; }
    }
  </style></head><body><main>
    <div class="header">
      ${restaurantName ? `<h1>${escape(restaurantName)}</h1>` : ""}
      ${restaurantAddress ? `<p class="sub">${escape(restaurantAddress)}</p>` : ""}
      ${contactParts.length > 0 ? `<p class="sub">${contactParts.join(" · ")}</p>` : ""}
      ${invoiceDetailsHtml(bill)}
      ${restaurantGstin ? `<p class="sub"><strong>GSTIN:</strong> ${escape(restaurantGstin)}</p>` : ""}
      <div><span class="doc-title">${bill.canSettle ? "CUSTOMER BILL" : "BILL ESTIMATE"} · ${escape(channelLabel)}</span></div>
    </div>

    <div class="meta-grid">
      <div class="meta-line"><strong>Bill No:</strong> ${escape(billNumber)}</div>
      <div class="meta-line"><strong>Bill Date:</strong> ${escape(billTimestamp)}</div>
      ${bill.tableNumber ? `<div class="meta-line"><strong>Table:</strong> Table ${escape(bill.tableNumber)}</div>` : ""}
      ${groupLabel ? `<div class="meta-line"><strong>Dining Group:</strong> Group ${escape(groupLabel)}</div>` : ""}
      ${bill.dailyTokenNumber ? `<div class="meta-line"><strong>Token:</strong> #TK-${escape(bill.dailyTokenNumber)}</div>` : ""}
      ${bill.vehiclePlate ? `<div class="meta-line"><strong>Vehicle:</strong> ${escape(bill.vehiclePlate)}${bill.parkingBay ? ` (Bay ${escape(bill.parkingBay)})` : ""}</div>` : ""}
      ${shareDescription ? `<div class="meta-line" style="grid-column: 1 / -1; color: #1d4ed8; font-weight: 600;">${escape(shareDescription)}</div>` : ""}
    </div>

    ${
      orders.length > 0
        ? orders
            .map(
              (o) => `<h2>ORD-${escape(String(o.orderNumber).padStart(4, "0"))}</h2>
        <table>
          <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
          <tbody>
          ${o.items
            .map(
              (i) =>
                `<tr><td>${escape(i.name)}${i.isRefill ? ' <span style="font-size:9px;color:#555;">(Refill)</span>' : ""}</td><td class="num">${escape(i.quantity)}</td><td class="num">${escape(money(i.unitPrice))}</td><td class="num">${escape(money(i.lineTotal))}</td></tr>`,
            )
            .join("")}
          </tbody>
        </table>`,
            )
            .join("")
        : `<p class="sub" style="text-align:center;margin:8px 0;">Split bill allocation summary</p>`
    }

    <table class="summary-table">
      <tbody>
        <tr><td>${bill.taxInclusive ? "Subtotal before tax" : "Subtotal"}</td><td class="num">${escape(money(bill.subtotal))}</td></tr>
        ${bill.discount > 0 ? `<tr><td>Discount</td><td class="num">-${escape(money(bill.discount))}</td></tr>` : ""}
        ${bill.tax > 0 ? invoiceTaxesHtml(bill) : ""}
        ${packagingCharge > 0 ? `<tr><td>Packaging Charges</td><td class="num">${escape(money(packagingCharge))}</td></tr>` : ""}
        ${leftoverPacking > 0 ? `<tr><td>Leftover Containers</td><td class="num">${escape(money(leftoverPacking))}</td></tr>` : ""}
        ${Math.abs(roundOff) >= 0.01 ? `<tr><td>Round-off</td><td class="num">${roundOff > 0 ? "+" : "-"}${escape(money(Math.abs(roundOff)))}</td></tr>` : ""}
        <tr class="total-row"><td>Total Amount</td><td class="num">${escape(money(bill.totalAmount))}</td></tr>
      </tbody>
    </table>

    ${
      totalPaid > 0
        ? `<h2>Payments Received</h2>
        <table><tbody>
        ${
          paymentsList.length > 0
            ? paymentsList.map((p) => `<tr><td>${escape(p.method)}</td><td class="num">${escape(money(p.amount))}</td></tr>`).join("")
            : `<tr><td>Paid</td><td class="num">${escape(money(totalPaid))}</td></tr>`
        }
        <tr class="total-row"><td>Total Paid</td><td class="num">${escape(money(totalPaid))}</td></tr>
        </tbody></table>`
        : ""
    }

    <table>
      <tbody>
        <tr class="due-row">
          <td>Remaining Balance</td>
          <td class="num">${escape(money(balanceDue))}</td>
        </tr>
      </tbody>
    </table>

    ${
      includeUpiQr && !suppressQr && balanceDue > 0 && qrSvgMarkup
        ? `<div class="upi-box">
          <p style="margin: 0; font-weight: bold; font-size: ${is58 ? "11px" : "12px"};">Pay ₹${balanceDue.toFixed(2)} with UPI</p>
          <div class="upi-qr">${qrSvgMarkup}</div>
          ${resolvedPayeeName ? `<p style="margin: 2px 0; font-size: 10.5px;"><strong>Payee:</strong> ${escape(resolvedPayeeName)}</p>` : ""}
          ${resolvedPayeeVpa ? `<p style="margin: 2px 0; font-size: 10.5px;"><strong>UPI ID:</strong> ${escape(resolvedPayeeVpa)}</p>` : ""}
          <p style="margin: 1px 0; font-size: 9px; color: #555; word-break: break-all;">Ref: ${escape(upiReference)}</p>
          <a class="upi-btn" href="${escape(upiUri)}">Open UPI App</a>
          <p style="margin: 4px 0 0 0; font-size: 9px; color: #666;">Scan with GPay, PhonePe, Paytm, or BHIM</p>
        </div>`
        : ""
    }

    ${
      bill.status === "Settled"
        ? `<p style="text-align: center; margin-top: 12px; font-weight: bold; color: #16a34a;">PAID IN FULL · SETTLED</p>`
        : `<p style="text-align: center; margin-top: 10px; font-size: 9.5px; color: #666;">${escape(bill.receiptFooter || "Thank you for dining with us.")}</p>`
    }
  </main></body></html>`;
}

export function receiptHtml(bill: TableBill, options: BillPrintOptions = {}): string {
  if (options.isEstimate) {
    return customerBillHtml(bill, options);
  }

  if (bill.status !== "Settled") {
    throw new Error("Only settled bills have payment receipts.");
  }

  const { paperWidth = "80mm" } = options;
  const is58 = paperWidth === "58mm";
  const is80 = paperWidth === "80mm";
  const isA4 = paperWidth === "A4" || paperWidth === "full";
  const maxWidth = is58 ? "54mm" : is80 ? "74mm" : "186mm";

  const restaurantName = cleanBillDetail(bill.restaurantName);
  const restaurantAddress = cleanBillDetail(bill.restaurantAddress);
  const restaurantPhone = cleanBillDetail(bill.restaurantContactPhone);
  const restaurantEmail = cleanBillDetail(bill.restaurantContactEmail);
  const restaurantGstin = cleanBillDetail(bill.restaurantGstin);
  const billNumber = resolveBillNumber(bill);
  const groupLabel = cleanBillDetail(bill.groupLabel);
  const shareDescription = formatShareDescription(bill.shareDescription);
  const recordedEmployee = cleanBillDetail(bill.settledByEmployeeName) || "Unavailable (legacy receipt)";
  const roundOff = resolveBillRoundOff(bill);
  const orders = getChargeableBillOrders(bill);

  return `<!doctype html><html><head><meta charset="utf-8">
  <title>Payment receipt ${escape(billNumber)}</title>
  <style>
    @page { size: ${is58 ? "58mm auto" : is80 ? "80mm auto" : "A4 portrait"}; margin: ${isA4 ? "12mm" : "2mm"}; }
    body { font: ${is58 ? "11px" : "13px"} system-ui, sans-serif; color: #111; background: white; margin: ${is58 || is80 ? "4px" : "20px"}; }
    main { max-width: ${maxWidth}; margin: auto; }
    h1 { font-size: ${is58 ? "15px" : "20px"}; text-align: center; margin-bottom: 4px; }
    h2 { font-size: ${is58 ? "13px" : "16px"}; }
    table { width: 100%; border-collapse: collapse; }
    td, th { padding: 4px 2px; text-align: left; border-bottom: 1px solid #ddd; }
    td.num, th.num, td:last-child, th:last-child { text-align: right; }
    .total { font-size: ${is58 ? "14px" : "17px"}; font-weight: bold; }
    .meta { overflow-wrap: anywhere; font-size: ${is58 ? "10px" : "12px"}; }
    @media print {
      body { margin: 0; }
      main { max-width: none; width: ${is58 ? "58mm" : is80 ? "80mm" : "100%"}; }
      tr { break-inside: avoid; }
    }
  </style></head><body><main>
    <h1>${escape(restaurantName || "Restaurant identity unavailable (legacy receipt)")}</h1>
    ${restaurantAddress ? `<p class="meta" style="text-align:center;">${escape(restaurantAddress)}</p>` : ""}
    ${restaurantPhone || restaurantEmail ? `<p class="meta" style="text-align:center;">${[restaurantPhone, restaurantEmail].filter(Boolean).map(escape).join(" · ")}</p>` : ""}
    ${invoiceDetailsHtml(bill)}
      ${restaurantGstin ? `<p class="meta" style="text-align:center;">GSTIN: ${escape(restaurantGstin)}</p>` : ""}
    <h2 style="text-align: center;">Payment receipt</h2>
    <p class="meta">Receipt: ${escape(billNumber)}<br>
    ${bill.tableNumber ? `Table: ${escape(bill.tableNumber)}<br>` : ""}
    ${groupLabel ? `Dining Group: ${escape(groupLabel)}<br>` : ""}
    ${escape(bill.settledAtUtc ? new Date(bill.settledAtUtc).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "Timestamp unavailable")} · Asia/Kolkata<br>
    Method: ${escape(bill.paymentMethod || "Unavailable")}<br>
    Recorded employee: ${escape(recordedEmployee)}</p>
    ${shareDescription ? `<p>${escape(shareDescription)}</p>` : ""}
    ${orders
      .map(
        (o) => `<h2>ORD-${escape(String(o.orderNumber).padStart(4, "0"))}</h2>
        <table><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>
        ${o.items.map((i) => `<tr><td>${escape(i.name)}</td><td class="num">${escape(i.quantity)}</td><td class="num">${escape(money(i.unitPrice))}</td><td class="num">${escape(money(i.lineTotal))}</td></tr>`).join("")}
        </tbody></table>`,
      )
      .join("")}
    <table><tbody>
      <tr><td>${bill.taxInclusive ? "Subtotal before tax" : "Subtotal"}</td><td>${escape(money(bill.subtotal))}</td></tr>
      ${invoiceTaxesHtml(bill)}
      <tr><td>Discount</td><td>${escape(money(bill.discount))}</td></tr>
      ${(bill.packagingCharge || 0) > 0 ? `<tr><td>Packaging Charges</td><td>${escape(money(bill.packagingCharge || 0))}</td></tr>` : ""}
      ${(bill.leftoverPackingCharge || 0) > 0 ? `<tr><td>Leftover Containers</td><td>${escape(money(bill.leftoverPackingCharge || 0))}</td></tr>` : ""}
      ${Math.abs(roundOff) >= 0.01 ? `<tr><td>Round-off</td><td>${roundOff > 0 ? "+" : "-"}${escape(money(Math.abs(roundOff)))}</td></tr>` : ""}
      <tr class="total"><td>Total collected</td><td>${escape(money(bill.totalAmount))}</td></tr>
    </tbody></table>
    ${(bill.payments || []).map((p) => `<p class="meta">${escape(p.method)}: ${escape(money(p.amount))} · ${escape(new Date(p.collectedAtUtc).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</p>`).join("")}
    ${bill.receiptFooter ? '<p style="text-align:center;overflow-wrap:anywhere">' + escape(bill.receiptFooter) + '</p>' : ""}
    <p style="font-size: 10px; color: #666; margin-top: 12px;">Payment collected externally. This receipt records the settlement; it does not confirm payment-provider processing.</p>
  </main></body></html>`;
}
