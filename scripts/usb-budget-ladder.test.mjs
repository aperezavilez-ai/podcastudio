// Escalera USB extendida (v3.0.0): perfiles 1440p/2160p y presupuesto
// en equivalentes 1080p (2160p=2, 1440p=1.5, 1080p=1, 720p o menos=0).
// Complementa —sin tocar— la suite histórica usb-budget.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  USB_OPEN_TIERS,
  decideUsbOpenTier,
  nextUsbTierDown,
  usbTierConstraints,
} from '../src/utils/usbBudget.mjs';

test('una 2160p viva agota el presupuesto: la siguiente apertura pedida a 1080p cae a 720p', () => {
  const live = [{ width: 3840, height: 2160 }];
  assert.equal(decideUsbOpenTier(live, '1080p'), '720p');
  assert.equal(decideUsbOpenTier(live), '720p');
});

test('pedir 2160p sin cámaras vivas lo concede', () => {
  assert.equal(decideUsbOpenTier([], '2160p'), '2160p');
});

test('pedir 2160p con una 1080p viva cae a 1080p', () => {
  const live = [{ width: 1920, height: 1080 }];
  assert.equal(decideUsbOpenTier(live, '2160p'), '1080p');
});

test('cadena completa de nextUsbTierDown', () => {
  assert.equal(nextUsbTierDown('2160p'), '1440p');
  assert.equal(nextUsbTierDown('1440p'), '1080p');
  assert.equal(nextUsbTierDown('1080p'), '720p');
  assert.equal(nextUsbTierDown('720p'), '480p');
  assert.equal(nextUsbTierDown('480p'), '480p');
});

test('regla de Luis (2026-12-08): el mínimo NO es literal — los escalones base son solo ideal', () => {
  // Sin selección del usuario, ninguna cámara trae piso: cada una
  // entrega lo que puede. La versión anterior de esta prueba exigía
  // .min en los escalones base y por eso vivía en rojo (7/1).
  for (const tier of ['2160p', '1440p', '1080p', '720p', '480p']) {
    assert.equal(USB_OPEN_TIERS[tier].width.min, undefined, `${tier} sin min de ancho`);
    assert.equal(USB_OPEN_TIERS[tier].height.min, undefined, `${tier} sin min de alto`);
    assert.equal(USB_OPEN_TIERS[tier].frameRate.min, undefined, `${tier} sin min de fps`);
  }
  assert.equal(usbTierConstraints('2160p'), USB_OPEN_TIERS['2160p']);
  assert.equal(usbTierConstraints('1440p', { strict: false }), USB_OPEN_TIERS['1440p']);
});

test('el piso existe SOLO en la variante estricta (el usuario seleccionó el perfil)', () => {
  const c1440 = usbTierConstraints('1440p', { strict: true });
  assert.equal(c1440.width.ideal, 2560);
  assert.equal(c1440.width.min, 1280);
  assert.equal(c1440.height.ideal, 1440);
  assert.equal(c1440.height.min, 720);
  assert.equal(c1440.frameRate.ideal, 30);
  assert.equal(c1440.frameRate.min, 15);
  const c2160 = usbTierConstraints('2160p', { strict: true });
  assert.equal(c2160.width.ideal, 3840);
  assert.equal(c2160.width.min, 1920);
  assert.equal(c2160.height.ideal, 2160);
  assert.equal(c2160.height.min, 1080);
  assert.equal(c2160.frameRate.min, 15);
  const c1080 = usbTierConstraints('1080p', { strict: true });
  assert.equal(c1080.width.min, 1280);
  assert.equal(c1080.height.min, 720);
  // La válvula de alivio y el suelo nunca llevan piso, ni en estricto.
  assert.equal(usbTierConstraints('720p', { strict: true }), USB_OPEN_TIERS['720p']);
  assert.equal(usbTierConstraints('480p', { strict: true }), USB_OPEN_TIERS['480p']);
  assert.equal(usbTierConstraints('no-existe', { strict: true }), null);
});

test('el default sigue dando 1080p/720p como en la suite histórica', () => {
  assert.equal(decideUsbOpenTier([]), '1080p');
  assert.equal(decideUsbOpenTier([{ width: 1920, height: 1080 }]), '1080p');
  assert.equal(decideUsbOpenTier([{ width: 1280, height: 720 }]), '1080p');
  const dos = [{ width: 1920, height: 1080 }, { width: 1920, height: 1080 }];
  assert.equal(decideUsbOpenTier(dos), '720p');
  assert.equal(decideUsbOpenTier(dos.slice(1)), '1080p');
});

test('720p se concede siempre (válvula de alivio)', () => {
  const live = [{ width: 3840, height: 2160 }, { width: 1920, height: 1080 }];
  assert.equal(decideUsbOpenTier(live, '720p'), '720p');
  assert.equal(decideUsbOpenTier(live, '2160p'), '720p');
});

test('una 1440p viva deja hueco solo para otra apertura menor', () => {
  const live = [{ width: 2560, height: 1440 }];
  // Restan 0.5 equivalentes: 1440p (1.5) y 1080p (1) no caben; 720p sí.
  assert.equal(decideUsbOpenTier(live, '1440p'), '720p');
  assert.equal(decideUsbOpenTier(live, '1080p'), '720p');
});
