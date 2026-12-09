export interface EmailMessage {
  to: string
  subject: string
  text: string
  sentAt: Date
}

class MailerService {
  private readonly outbox: EmailMessage[] = []

  async send(to: string, subject: string, text: string): Promise<void> {
    const message: EmailMessage = {
      to,
      subject,
      text,
      sentAt: new Date(),
    }

    if (process.env.NODE_ENV === "test") {
      this.outbox.push(message)
      return
    }

    // En producción aquí se conectaría un proveedor SMTP / Resend usando variables de entorno.
    this.outbox.push(message)
    console.info(`[Mailer] To: ${to} | Subject: ${subject}`)
  }

  async sendAppointmentConfirmation(params: {
    to: string
    clientName: string
    businessName: string
    serviceName: string
    startsAt: Date
  }): Promise<void> {
    const when = params.startsAt.toISOString()
    await this.send(
      params.to,
      `Turno confirmado en ${params.businessName}`,
      `Hola ${params.clientName}, tu turno para "${params.serviceName}" en ${params.businessName} quedó confirmado para ${when}.`,
    )
  }

  async sendAppointmentCancellation(params: {
    to: string
    clientName: string
    businessName: string
    serviceName: string
    startsAt: Date
  }): Promise<void> {
    const when = params.startsAt.toISOString()
    await this.send(
      params.to,
      `Turno cancelado en ${params.businessName}`,
      `Hola ${params.clientName}, tu turno para "${params.serviceName}" en ${params.businessName} (${when}) fue cancelado.`,
    )
  }

  getOutbox(): readonly EmailMessage[] {
    return this.outbox
  }

  clearOutbox(): void {
    this.outbox.length = 0
  }
}

export const mailer = new MailerService()
