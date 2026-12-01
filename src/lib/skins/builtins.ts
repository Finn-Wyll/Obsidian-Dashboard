// Registers the built-in skins beyond the default.
import { registerSkin } from "./registry";
import { redlineSkin } from "./redline";
import { levelUpSkin } from "./levelup";
import { glamSkin } from "./glam";

registerSkin(redlineSkin);
registerSkin(levelUpSkin);
registerSkin(glamSkin);
