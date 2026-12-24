/** Names whoever last signed in here on the header's account link. */
import { rememberedLogin } from "../lib/account/remembered";

const login = rememberedLogin();
const link = document.querySelector("[data-account]");
if (login && link) link.textContent = login;
