export function successResponse(data, message = 'Request successful') {
  return { success: true, message, data };
}

export function errorResponse(message, code) {
  return { success: false, message, data: null, error: { code } };
}
