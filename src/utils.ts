import sdk, { DeviceProvider, StreamService } from "@scrypted/sdk";
import { createAsyncQueue } from '../../scrypted/common/src/async-queue';

export interface RemoteLogService {
    console: Console;

    disconnect(): Promise<void>;
    push(props: { level: LogLevel, plugin: string, message: string, timestamp: Date }): Promise<void>;
}

export enum RemoteLogServiceEnum {
    Syslog = 'Syslog',
}

export enum LogLevel {
    ERROR = 'ERROR',
    WARN = 'WARN',
    NOTICE = 'NOTICE',
    INFO = 'INFO',
    DEBUG = 'DEBUG',
}

export const getPluginConsole = async (props: {
    pluginId: string,
}) => {
    const { pluginId } = props;

    // The console stream first message identifies the console being read.
    // "undefined" is the plugin console itself.
    const inputQueue = createAsyncQueue<Buffer>();
    inputQueue.submit(Buffer.from('undefined', 'utf8'));

    // Ending the input stream closes the console read on the host and aborts
    // the returned generator.
    const close = () => {
        inputQueue.end();
        inputQueue.clear();
    };

    try {
        const plugin = sdk.systemManager.getDeviceByName<DeviceProvider>("@scrypted/core");
        const streamSvc = await plugin.getDevice('consoleservice') as StreamService<Buffer | string, Buffer>;
        const streamSvcDirect = await sdk.connectRPCObject(streamSvc);
        const remoteGenerator = await streamSvcDirect.connectStream(inputQueue.queue as AsyncGenerator<Buffer | string>, {
            pluginId
        });

        return { remoteGenerator, close };
    }
    catch (e) {
        close();
        throw e;
    }
}

export const parseLog = (lineParent: string) => {
    const line = lineParent.replaceAll('\n', '');
    const cameraRegex = /^(\[.*\]) .*, .* - \[(.*)\]: (.*)$/;
    const matchCamera = line.match(cameraRegex);

    if (matchCamera) {
        const cameraName = matchCamera[1];
        const severity = matchCamera[2] as LogLevel;
        const messageBody = matchCamera[3];

        const message = `[${severity}]: ${cameraName} - ${messageBody}`;

        return { severity, message };
    } else {
        const pluginRegex = /^.*, .* - \[(.*)\]: (.*)$/;
        const matchPlugin = line.match(pluginRegex);

        if (matchPlugin) {
            const severity = matchPlugin[1] as LogLevel;
            const messageBody = matchPlugin[2];

            const message = `[${severity}]: ${messageBody}`;

            return { severity, message };
        }
    }

    return { message: line, severity: LogLevel.NOTICE };
}