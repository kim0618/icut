import { onRequestGet as __api_photos_file__owner___filename__js_onRequestGet } from "/home/tjd618/icut/functions/api/photos/file/[owner]/[filename].js"
import { onRequestDelete as __api_photos__owner___filename__js_onRequestDelete } from "/home/tjd618/icut/functions/api/photos/[owner]/[filename].js"
import { onRequestGet as __api_check_username_js_onRequestGet } from "/home/tjd618/icut/functions/api/check-username.js"
import { onRequestPost as __api_login_js_onRequestPost } from "/home/tjd618/icut/functions/api/login.js"
import { onRequestPost as __api_logout_js_onRequestPost } from "/home/tjd618/icut/functions/api/logout.js"
import { onRequestGet as __api_me_js_onRequestGet } from "/home/tjd618/icut/functions/api/me.js"
import { onRequestGet as __api_photos_index_js_onRequestGet } from "/home/tjd618/icut/functions/api/photos/index.js"
import { onRequestPost as __api_photos_index_js_onRequestPost } from "/home/tjd618/icut/functions/api/photos/index.js"
import { onRequestPost as __api_register_js_onRequestPost } from "/home/tjd618/icut/functions/api/register.js"
import { onRequestGet as __api_users_js_onRequestGet } from "/home/tjd618/icut/functions/api/users.js"

export const routes = [
    {
      routePath: "/api/photos/file/:owner/:filename",
      mountPath: "/api/photos/file/:owner",
      method: "GET",
      middlewares: [],
      modules: [__api_photos_file__owner___filename__js_onRequestGet],
    },
  {
      routePath: "/api/photos/:owner/:filename",
      mountPath: "/api/photos/:owner",
      method: "DELETE",
      middlewares: [],
      modules: [__api_photos__owner___filename__js_onRequestDelete],
    },
  {
      routePath: "/api/check-username",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_check_username_js_onRequestGet],
    },
  {
      routePath: "/api/login",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_login_js_onRequestPost],
    },
  {
      routePath: "/api/logout",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_logout_js_onRequestPost],
    },
  {
      routePath: "/api/me",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_me_js_onRequestGet],
    },
  {
      routePath: "/api/photos",
      mountPath: "/api/photos",
      method: "GET",
      middlewares: [],
      modules: [__api_photos_index_js_onRequestGet],
    },
  {
      routePath: "/api/photos",
      mountPath: "/api/photos",
      method: "POST",
      middlewares: [],
      modules: [__api_photos_index_js_onRequestPost],
    },
  {
      routePath: "/api/register",
      mountPath: "/api",
      method: "POST",
      middlewares: [],
      modules: [__api_register_js_onRequestPost],
    },
  {
      routePath: "/api/users",
      mountPath: "/api",
      method: "GET",
      middlewares: [],
      modules: [__api_users_js_onRequestGet],
    },
  ]