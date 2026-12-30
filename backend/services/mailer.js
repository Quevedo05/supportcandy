const nodemailer = require('nodemailer');
const dns = require('dns');

// Resuelve un hostname a su primera dirección IPv4.
// El servidor no tiene conectividad IPv6 y smtp.gmail.com devuelve IPv6
// primero, lo que hace fallar la conexión aunque family:4 esté activo.
function resolveIpv4(hostname) {
  return new Promise((resolve) => {
    dns.resolve4(hostname, (err, addresses) => {
      if (err || !addresses?.length) resolve(hostname);
      else resolve(addresses[0]);
    });
  });
}

async function makeTransporter(host, port, user, pass, extra = {}) {
  const resolvedHost = await resolveIpv4(host);
  return nodemailer.createTransport({
    host: resolvedHost,
    port,
    secure: false,
    auth: { user, pass },
    tls: { servername: host },
    ...extra,
  });
}

function getTransporter(extra = {}) {
  return makeTransporter(
    process.env.SMTP_HOST,
    parseInt(process.env.SMTP_PORT || '587', 10),
    process.env.SMTP_USER,
    process.env.SMTP_PASS,
    extra,
  );
}

// Invitaciones y reseteos los dispara un admin desde una pantalla: si el SMTP no responde, hay que
// avisarle en segundos (con los plazos por defecto de nodemailer esperaba hasta 30 s o 2 min).
const TIMEOUTS_ADMIN = { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000 };

// Link de activación (el mismo que va en el correo). Solo se devuelve al admin cuando el correo falla.
function armarLinkActivacion(token) {
  const sistemaUrl = process.env.SISTEMA_URL || 'https://sistema.agenciacalidadsanjuan.com.ar';
  return `${sistemaUrl}/?activar=${token}`;
}

// Motivo legible de un error de correo (sin datos sensibles)
function motivoCorreo(err) {
  const c = err && err.code;
  if (!process.env.SMTP_HOST) return 'El servidor de correo no está configurado (falta SMTP_HOST).';
  if (c === 'EAUTH') return 'El servidor de correo rechazó el usuario o la contraseña.';
  if (c === 'ECONNREFUSED' || /ECONNREFUSED/.test((err && err.message) || '')) return 'El servidor de correo rechazó la conexión.';
  if (c === 'ETIMEDOUT' || c === 'ESOCKET' || c === 'ECONNECTION') return 'El servidor de correo no respondió a tiempo.';
  if (c === 'EENVELOPE') return 'La dirección de correo fue rechazada.';
  return 'No se pudo enviar el correo.';
}

async function enviarInvitacion({ nombre, email, token, modulo, rol }) {
  const link = armarLinkActivacion(token);

  const sistemaLabel = modulo === 'savean' ? 'SAVEAN — Guías de Origen Fitosanitario'
    : modulo === 'carpa' ? 'Carpa (Ventas)' : 'Sistema de Tickets';
  const rolLabel =
    modulo === 'savean'
      ? rol === 'admin' ? 'Director / Agencia' : 'Inspector Barrerista'
      : modulo === 'carpa' ? 'Operativo'
      : rol === 'admin' ? 'Administrador' : 'Colaborador';

  const transporter = await getTransporter(TIMEOUTS_ADMIN);
  await transporter.sendMail({
    from: `"Agencia de Calidad San Juan" <${process.env.SMTP_FROM}>`,
    to: email,
    subject: 'Bienvenido/a al Sistema de Gestión — Agencia de Calidad San Juan',
    html: `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
          <tr><td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
              <!-- Header -->
              <tr>
                <td style="background:#7F1D1D;padding:32px 40px;text-align:center;">
                  <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:bold;">Agencia de Calidad San Juan</h1>
                  <p style="color:#fca5a5;margin:8px 0 0;font-size:14px;">Ministerio de Producción</p>
                </td>
              </tr>
              <!-- Body -->
              <tr>
                <td style="padding:40px;">
                  <p style="color:#374151;font-size:16px;margin:0 0 16px;">Hola <strong>${nombre}</strong>,</p>
                  <p style="color:#374151;font-size:15px;margin:0 0 24px;">
                    Fuiste invitado/a a acceder al <strong>${sistemaLabel}</strong> con el rol de <strong>${rolLabel}</strong>.
                  </p>
                  <p style="color:#374151;font-size:15px;margin:0 0 8px;">
                    Para activar tu cuenta y crear tu contraseña, hacé clic en el siguiente botón:
                  </p>
                  <div style="text-align:center;margin:32px 0;">
                    <a href="${link}" style="background:#FF9500;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:16px;font-weight:bold;display:inline-block;">
                      Activar mi cuenta
                    </a>
                  </div>
                  <p style="color:#6b7280;font-size:13px;margin:0 0 8px;">
                    O copiá este link en tu navegador:
                  </p>
                  <p style="color:#3b82f6;font-size:13px;word-break:break-all;margin:0 0 24px;">
                    <a href="${link}" style="color:#3b82f6;">${link}</a>
                  </p>
                  <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:12px 16px;">
                    <p style="color:#92400e;font-size:13px;margin:0;">
                      ⚠️ Este link es válido por <strong>48 horas</strong>. Si no lo usás en ese plazo, pedile al administrador que te reenvíe la invitación.
                    </p>
                  </div>
                </td>
              </tr>
              <!-- Footer -->
              <tr>
                <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
                  <p style="color:#9ca3af;font-size:12px;margin:0;">
                    © ${new Date().getFullYear()} Agencia de Calidad San Juan · Si no solicitaste este acceso, ignorá este mensaje.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  });
}

async function enviarAsignacionTicket({ nombre, email, ticket }) {
  const sistemaUrl = process.env.SISTEMA_URL || 'https://sistema.agenciacalidadsanjuan.com.ar';

  const transporter = await getTransporter();
  await transporter.sendMail({
    from: `"Agencia de Calidad San Juan" <${process.env.SMTP_FROM}>`,
    to: email,
    subject: `[Ticket #${ticket.numero}] Se te asignó una solicitud`,
    html: `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
          <tr><td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
              <tr>
                <td style="background:#7F1D1D;padding:32px 40px;text-align:center;">
                  <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:bold;">Agencia de Calidad San Juan</h1>
                  <p style="color:#fca5a5;margin:8px 0 0;font-size:14px;">Sistema de Tickets</p>
                </td>
              </tr>
              <tr>
                <td style="padding:40px;">
                  <p style="color:#374151;font-size:16px;margin:0 0 16px;">Hola <strong>${nombre}</strong>,</p>
                  <p style="color:#374151;font-size:15px;margin:0 0 24px;">
                    Se te asignó la siguiente solicitud:
                  </p>
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin:0 0 24px;">
                    <tr>
                      <td style="padding:20px 24px;">
                        <p style="color:#6b7280;font-size:12px;margin:0 0 4px;text-transform:uppercase;letter-spacing:0.05em;">Ticket</p>
                        <p style="color:#111827;font-size:18px;font-weight:bold;margin:0 0 16px;">#${ticket.numero}</p>
                        <p style="color:#6b7280;font-size:12px;margin:0 0 4px;text-transform:uppercase;letter-spacing:0.05em;">Solicitante</p>
                        <p style="color:#374151;font-size:15px;margin:0 0 16px;">${ticket.ciudadanoNombre || '—'}</p>
                        <p style="color:#6b7280;font-size:12px;margin:0 0 4px;text-transform:uppercase;letter-spacing:0.05em;">Asunto</p>
                        <p style="color:#374151;font-size:15px;margin:0;">${ticket.titulo}</p>
                      </td>
                    </tr>
                  </table>
                  <div style="text-align:center;margin:32px 0;">
                    <a href="${sistemaUrl}" style="background:#FF9500;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:16px;font-weight:bold;display:inline-block;">
                      Ver ticket en el sistema
                    </a>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
                  <p style="color:#9ca3af;font-size:12px;margin:0;">
                    © ${new Date().getFullYear()} Agencia de Calidad San Juan · Este es un mensaje automático, no respondas este correo.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  });
}

// ─── SAVEAN transporter (resuelto a IPv4 en cada envío) ──────────────────────

function getSaveanTransporter() {
  return makeTransporter(
    process.env.SAVEAN_SMTP_HOST,
    parseInt(process.env.SAVEAN_SMTP_PORT || '587', 10),
    process.env.SAVEAN_SMTP_USER,
    process.env.SAVEAN_SMTP_PASS,
  );
}

async function enviarGuiaPorEmail(guia) {
  if (!guia.emailContacto) return;

  const { generarPdfGuia } = require('./pdfGuia');
  const pdfBuffer = await generarPdfGuia(guia);

  const sistemaUrl = process.env.SISTEMA_URL || 'https://sistema.agenciacalidadsanjuan.com.ar';
  const verUrl = `${sistemaUrl}/?verificar=${guia.token}`;

  const saveanTransporter = await getSaveanTransporter();
  await saveanTransporter.sendMail({
    from: `"SAVEAN — Agencia Calidad San Juan" <${process.env.SAVEAN_SMTP_USER}>`,
    to: guia.emailContacto,
    subject: `Guía de Origen ${guia.numero} — SAVEAN`,
    attachments: [
      {
        filename: `${guia.numero}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
    html: `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
          <tr><td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
              <tr>
                <td style="background:#7F1D1D;padding:28px 40px;">
                  <h1 style="color:#ffffff;margin:0;font-size:19px;font-weight:bold;">SAVEAN — Agencia Calidad San Juan</h1>
                  <p style="color:#fca5a5;margin:6px 0 0;font-size:13px;">Guía de Origen Fitosanitario</p>
                </td>
              </tr>
              <tr>
                <td style="padding:36px 40px;">
                  <p style="color:#374151;font-size:15px;margin:0 0 20px;">
                    Se generó exitosamente su guía de origen. Encontrará el documento adjunto a este correo.
                  </p>
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin:0 0 24px;">
                    <tr>
                      <td style="padding:18px 22px;">
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Número de guía</p>
                        <p style="color:#111827;font-size:20px;font-weight:bold;margin:0 0 14px;">${guia.numero}</p>
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Remitente</p>
                        <p style="color:#374151;font-size:14px;margin:0 0 14px;">${guia.remitenteNombre}</p>
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Destinatario</p>
                        <p style="color:#374151;font-size:14px;margin:0 0 14px;">${guia.destinatarioNombre}</p>
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Vencimiento</p>
                        <p style="color:#374151;font-size:14px;margin:0;">${new Date(guia.fechaVencimiento).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })}</p>
                      </td>
                    </tr>
                  </table>
                  <p style="color:#374151;font-size:14px;margin:0 0 8px;">También podés verificar esta guía online:</p>
                  <div style="text-align:center;margin:20px 0;">
                    <a href="${verUrl}" style="background:#FF9500;color:#ffffff;text-decoration:none;padding:12px 28px;border-radius:8px;font-size:15px;font-weight:bold;display:inline-block;">
                      Verificar guía
                    </a>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="background:#f9fafb;padding:18px 40px;border-top:1px solid #e5e7eb;text-align:center;">
                  <p style="color:#9ca3af;font-size:11px;margin:0;">
                    © ${new Date().getFullYear()} Agencia de Calidad San Juan · Ministerio de Producción · Este es un mensaje automático.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  });
}

async function enviarResetPassword({ nombre, email, token, modulo, rol }) {
  const sistemaUrl = process.env.SISTEMA_URL || 'https://sistema.agenciacalidadsanjuan.com.ar';
  const link = `${sistemaUrl}/?activar=${token}`;

  const sistemaLabel = modulo === 'savean' ? 'SAVEAN — Guías de Origen Fitosanitario' : modulo === 'carpa' ? 'Carpa (Ventas)' : 'Sistema de Tickets';

  const transporter = await getTransporter(TIMEOUTS_ADMIN);
  await transporter.sendMail({
    from: `"Agencia de Calidad San Juan" <${process.env.SMTP_FROM}>`,
    to: email,
    subject: 'Restablecé tu contraseña — Agencia de Calidad San Juan',
    html: `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
          <tr><td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
              <tr>
                <td style="background:#7F1D1D;padding:32px 40px;text-align:center;">
                  <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:bold;">Agencia de Calidad San Juan</h1>
                  <p style="color:#fca5a5;margin:8px 0 0;font-size:14px;">Ministerio de Producción</p>
                </td>
              </tr>
              <tr>
                <td style="padding:40px;">
                  <p style="color:#374151;font-size:16px;margin:0 0 16px;">Hola <strong>${nombre}</strong>,</p>
                  <p style="color:#374151;font-size:15px;margin:0 0 24px;">
                    El administrador del <strong>${sistemaLabel}</strong> inició un restablecimiento de tu contraseña.
                  </p>
                  <p style="color:#374151;font-size:15px;margin:0 0 8px;">
                    Para crear una nueva contraseña, hacé clic en el siguiente botón:
                  </p>
                  <div style="text-align:center;margin:32px 0;">
                    <a href="${link}" style="background:#FF9500;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:16px;font-weight:bold;display:inline-block;">
                      Crear nueva contraseña
                    </a>
                  </div>
                  <p style="color:#6b7280;font-size:13px;margin:0 0 8px;">
                    O copiá este link en tu navegador:
                  </p>
                  <p style="color:#3b82f6;font-size:13px;word-break:break-all;margin:0 0 24px;">
                    <a href="${link}" style="color:#3b82f6;">${link}</a>
                  </p>
                  <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:12px 16px;">
                    <p style="color:#92400e;font-size:13px;margin:0;">
                      ⚠️ Este link es válido por <strong>48 horas</strong>. Si no solicitaste este cambio, contactá al administrador.
                    </p>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
                  <p style="color:#9ca3af;font-size:12px;margin:0;">
                    © ${new Date().getFullYear()} Agencia de Calidad San Juan · Si no solicitaste este cambio, ignorá este mensaje.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  });
}

async function enviarIngresoPorEmail(ingreso) {
  if (!ingreso.emailConductor) return;

  const { generarPdfIngreso } = require('./pdfIngreso');
  const pdfBuffer = await generarPdfIngreso(ingreso);

  const saveanTransporter = await getSaveanTransporter();
  await saveanTransporter.sendMail({
    from: `"SAVEAN — Agencia Calidad San Juan" <${process.env.SAVEAN_SMTP_USER}>`,
    to: ingreso.emailConductor,
    subject: `Acta de Ingreso ${ingreso.numero} — SAVEAN`,
    attachments: [
      {
        filename: `${ingreso.numero}.pdf`,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
    html: `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
          <tr><td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
              <tr>
                <td style="background:#7F1D1D;padding:28px 40px;">
                  <h1 style="color:#ffffff;margin:0;font-size:19px;font-weight:bold;">SAVEAN — Agencia Calidad San Juan</h1>
                  <p style="color:#fca5a5;margin:6px 0 0;font-size:13px;">Control Fitosanitario de Entrada</p>
                </td>
              </tr>
              <tr>
                <td style="padding:36px 40px;">
                  <p style="color:#374151;font-size:15px;margin:0 0 20px;">
                    Se adjunta el acta de ingreso a la Provincia de San Juan generada en barrera.
                  </p>
                  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;margin:0 0 24px;">
                    <tr>
                      <td style="padding:18px 22px;">
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Número de acta</p>
                        <p style="color:#111827;font-size:20px;font-weight:bold;margin:0 0 14px;">${ingreso.numero}</p>
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Barrera</p>
                        <p style="color:#374151;font-size:14px;margin:0 0 14px;">${ingreso.barreraNombre || '—'}</p>
                        <p style="color:#6b7280;font-size:11px;margin:0 0 3px;text-transform:uppercase;letter-spacing:0.05em;">Inspector</p>
                        <p style="color:#374151;font-size:14px;margin:0;">${ingreso.inspectorNombre || '—'}</p>
                      </td>
                    </tr>
                  </table>
                  <p style="color:#6b7280;font-size:13px;margin:0;">
                    El documento adjunto contiene el Acta Fitozoosanitaria y la Declaración Jurada de Productos Vegetales.
                  </p>
                </td>
              </tr>
              <tr>
                <td style="background:#f9fafb;padding:18px 40px;border-top:1px solid #e5e7eb;text-align:center;">
                  <p style="color:#9ca3af;font-size:11px;margin:0;">
                    © ${new Date().getFullYear()} Agencia de Calidad San Juan · Ministerio de Producción · Este es un mensaje automático.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  });
}

const ROL_LABELS_SAVEAN = {
  admin:          'Administrador',
  inspector:      'Inspector (Barrerista)',
  sanidad:        'Sanidad',
  punto_control:  'Punto de Control',
};

async function enviarInvitacionSavean({ nombre, email, token, rol }) {
  const sistemaUrl = process.env.SISTEMA_URL || 'https://sistema.agenciacalidadsanjuan.com.ar';
  const link = `${sistemaUrl}/?activar=${token}`;
  const rolLabel = ROL_LABELS_SAVEAN[rol] || rol;

  const saveanTransporter = await getSaveanTransporter();
  await saveanTransporter.sendMail({
    from: `"SAVEAN — Agencia Calidad San Juan" <${process.env.SAVEAN_SMTP_USER}>`,
    to: email,
    subject: 'Invitación al sistema SAVEAN — Agencia de Calidad San Juan',
    html: `
      <!DOCTYPE html>
      <html lang="es">
      <head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
      <body style="margin:0;padding:0;background:#f4f6f9;font-family:Arial,sans-serif;">
        <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f9;padding:40px 0;">
          <tr><td align="center">
            <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">
              <tr>
                <td style="background:#7F1D1D;padding:32px 40px;text-align:center;">
                  <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:bold;">SAVEAN</h1>
                  <p style="color:#fca5a5;margin:8px 0 0;font-size:14px;">Agencia de Calidad San Juan · Ministerio de Producción</p>
                </td>
              </tr>
              <tr>
                <td style="padding:40px;">
                  <p style="color:#374151;font-size:16px;margin:0 0 16px;">Hola <strong>${nombre}</strong>,</p>
                  <p style="color:#374151;font-size:15px;margin:0 0 24px;">
                    Fuiste invitado/a al sistema <strong>SAVEAN — Guías de Origen Fitosanitario</strong>
                    con el rol de <strong>${rolLabel}</strong>.
                  </p>
                  <p style="color:#374151;font-size:15px;margin:0 0 8px;">
                    Para activar tu cuenta y crear tu contraseña, hacé clic en el botón:
                  </p>
                  <div style="text-align:center;margin:32px 0;">
                    <a href="${link}" style="background:#FF9500;color:#ffffff;text-decoration:none;padding:14px 32px;border-radius:8px;font-size:16px;font-weight:bold;display:inline-block;">
                      Activar mi cuenta
                    </a>
                  </div>
                  <p style="color:#6b7280;font-size:13px;margin:0 0 6px;">O copiá este link en tu navegador:</p>
                  <p style="font-size:13px;word-break:break-all;margin:0 0 24px;">
                    <a href="${link}" style="color:#3b82f6;">${link}</a>
                  </p>
                  <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:12px 16px;">
                    <p style="color:#92400e;font-size:13px;margin:0;">
                      ⚠️ Este link es válido por <strong>48 horas</strong>. Si no lo usás en ese plazo, pedile al administrador que te reenvíe la invitación.
                    </p>
                  </div>
                </td>
              </tr>
              <tr>
                <td style="background:#f9fafb;padding:20px 40px;border-top:1px solid #e5e7eb;text-align:center;">
                  <p style="color:#9ca3af;font-size:12px;margin:0;">
                    © ${new Date().getFullYear()} Agencia de Calidad San Juan · Si no solicitaste este acceso, ignorá este mensaje.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  });
}

module.exports = { armarLinkActivacion, motivoCorreo, enviarInvitacion, enviarResetPassword, enviarAsignacionTicket, enviarGuiaPorEmail, enviarIngresoPorEmail, enviarInvitacionSavean };
